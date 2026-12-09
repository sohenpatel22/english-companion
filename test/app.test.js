import test from "node:test";
import assert from "node:assert/strict";
import worker, { parseLesson } from "../src/worker.js";
import { parseReply, compareSpeech, review, nextStreak } from "../public/logic.js";

const post = (path, body, headers = {}) => new Request(`http://x${path}`, { method: "POST", body: JSON.stringify(body), headers });
const ai = (run) => ({ AI: { run } });
const hello = { messages: [{ role: "user", content: "hi" }] };

test("chat returns the model reply and drops injected system messages", async () => {
  let seen;
  const env = ai(async (_m, input) => ((seen = input.messages), { choices: [{ message: { content: "EN: Hi" } }] }));
  const res = await worker.fetch(post("/api/chat", { messages: [{ role: "system", content: "evil" }, ...hello.messages] }), env);
  assert.equal((await res.json()).reply, "EN: Hi");
  assert.deepEqual(seen.map((m) => m.role), ["system", "user"]);
});

test("passcode is enforced when set", async () => {
  const env = { ...ai(async () => ({ response: "ok" })), APP_PASSCODE: "abc" };
  assert.equal((await worker.fetch(post("/api/chat", hello), env)).status, 401);
  assert.equal((await worker.fetch(post("/api/chat", hello, { "x-passcode": "abc" }), env)).status, 200);
});

test("lesson retries once after broken JSON", async () => {
  let calls = 0;
  const good = JSON.stringify({ words: [{ en: "a", meaning: "b" }], sentences: [{ en: "c" }], quiz: [{ question: "q", options: ["x"], answer: 5 }] });
  const env = ai(async () => ({ response: ++calls === 1 ? "oops {" : "```json\n" + good + "\n```" }));
  const res = await worker.fetch(post("/api/lesson", { topic: "t" }), env);
  assert.equal(res.status, 200);
  assert.equal(calls, 2);
  assert.deepEqual((await res.json()).lesson.quiz, []);
  assert.throws(() => parseLesson("{}"));
});

test("model failure uses the Groq backup, or reports unavailable without one", async (t) => {
  const broken = ai(async () => { throw new Error("daily limit"); });
  t.mock.method(console, "error", () => {});
  assert.equal((await worker.fetch(post("/api/chat", hello), broken)).status, 503);
  t.mock.method(globalThis, "fetch", async () => Response.json({ choices: [{ message: { content: "backup" } }] }));
  const res = await worker.fetch(post("/api/chat", hello), { ...broken, GROQ_API_KEY: "k" });
  assert.equal((await res.json()).reply, "backup");
});

test("reply parsing, speech scoring, revision and streak", () => {
  assert.deepEqual(parseReply("**EN:** Hi\nHELP: a\nb\nFIX: c"), { en: "Hi", help: "a\nb", fix: "c" });
  assert.equal(parseReply("plain").en, "plain");
  assert.equal(compareSpeech("How are you?", "how are you"), 1);
  assert.ok(compareSpeech("How are you?", "you") < 0.5);
  assert.equal(review({ box: 1 }, true, 0).due, 2 * 86_400_000);
  assert.equal(review({ box: 3 }, false, 0).box, 0);
  assert.equal(nextStreak({ streak: 2, last: "2026-3-31" }, new Date(2026, 3, 1)).streak, 3);
  assert.equal(nextStreak({ streak: 2, last: "2026-3-1" }, new Date(2026, 3, 1)).streak, 1);
});
