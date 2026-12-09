import { chatSystem, lessonPrompt } from "./prompts.js";

const CHAT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const SPEECH_MODEL = "@cf/openai/whisper-large-v3-turbo";
// only used if GROQ_API_KEY is set
const GROQ_MODEL = "openai/gpt-oss-120b";

const MAX_AUDIO_BYTES = 300_000;

const json = (data, status = 200) => Response.json(data, { status });

async function askModel(env, messages, maxTokens) {
  try {
    const out = await env.AI.run(CHAT_MODEL, {
      messages,
      max_completion_tokens: maxTokens,
      temperature: 0.6,
      chat_template_kwargs: { enable_thinking: false },
    });
    const text = out?.choices?.[0]?.message?.content ?? out?.response;
    if (!text) throw new Error("empty reply from model");
    return text;
  } catch (err) {
    if (!env.GROQ_API_KEY) throw err;
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.GROQ_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({ model: GROQ_MODEL, messages, max_completion_tokens: maxTokens + 600, reasoning_effort: "low" }),
    });
    if (!res.ok) throw new Error(`backup model failed: ${res.status}`);
    const text = (await res.json()).choices?.[0]?.message?.content;
    if (!text) throw new Error("empty reply from backup model");
    return text;
  }
}

export function parseLesson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  const lesson = JSON.parse(text.slice(start, end + 1));
  const list = (v) => (Array.isArray(v) ? v : []);
  lesson.words = list(lesson.words).filter((w) => w?.en && w?.meaning);
  lesson.sentences = list(lesson.sentences).filter((s) => s?.en);
  lesson.quiz = list(lesson.quiz).filter(
    (q) => q?.question && Array.isArray(q.options) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length
  );
  if (!lesson.words.length || !lesson.sentences.length) throw new Error("incomplete lesson");
  return lesson;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function handle(request, env, path) {
  if (path === "/api/transcribe") {
    const audio = await request.arrayBuffer();
    if (!audio.byteLength || audio.byteLength > MAX_AUDIO_BYTES) return json({ error: "bad_audio" }, 400);
    const lang = new URL(request.url).searchParams.get("lang");
    const out = await env.AI.run(SPEECH_MODEL, {
      audio: toBase64(audio),
      vad_filter: true,
      ...(lang === "en" ? { language: "en" } : {}),
    });
    return json({ text: (out?.text || "").trim() });
  }

  const body = await request.json().catch(() => null);
  if (!body) return json({ error: "bad_request" }, 400);

  if (path === "/api/chat") {
    const history = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) }));
    if (!history.length) return json({ error: "bad_request" }, 400);
    const messages = [{ role: "system", content: chatSystem(body.profile, body.scenario) }, ...history];
    return json({ reply: await askModel(env, messages, 500) });
  }

  if (path === "/api/lesson") {
    if (!body.topic) return json({ error: "bad_request" }, 400);
    const messages = lessonPrompt(body.profile, body.topic);
    // model sometimes returns broken JSON, retry once
    for (let attempt = 0; ; attempt++) {
      const text = await askModel(env, messages, 2500);
      try {
        return json({ lesson: parseLesson(text) });
      } catch (err) {
        if (attempt === 1) throw err;
      }
    }
  }

  return json({ error: "not_found" }, 404);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    // optional passcode so strangers can't burn the free quota
    if (env.APP_PASSCODE && request.headers.get("x-passcode") !== env.APP_PASSCODE) {
      return json({ error: "passcode" }, 401);
    }
    try {
      return await handle(request, env, path);
    } catch (err) {
      console.error(err);
      return json({ error: "model_unavailable" }, 503);
    }
  },
};
