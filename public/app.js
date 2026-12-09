import { parseReply, compareSpeech, review, nextStreak, dayKey } from "./logic.js";

const TOPICS = [
  "Greetings and introducing yourself", "Talking about your family", "Numbers, time and days",
  "In the kitchen: food and cooking", "Daily routine", "Shopping and asking the price",
  "Talking on the phone", "At the doctor", "Asking for directions", "Bank and money",
  "Travelling by bus, train and airplane", "Talking to your child's teacher", "Weather and festivals",
  "Talking about yesterday (past tense)", "Talking about tomorrow (future)", "Asking questions: what, where, when, why",
];

const SCENES = [
  ["Free chat", ""],
  ["At the vegetable market", "You are a vegetable seller and she is the customer"],
  ["At the doctor", "You are a family doctor and she is the patient"],
  ["Phone call", "You are a relative's neighbour who answers the phone"],
  ["Meeting a new neighbour", "You are a new neighbour meeting her for the first time"],
  ["At the airport", "You are an airport officer and she is the passenger"],
];

const DEFAULTS = { name: "", help: "both", rate: 0.8, passcode: "", streak: 0, last: "", done: [], lessons: {}, words: [], chat: [], scene: "" };
const state = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("companion") || "{}") };
const save = () => localStorage.setItem("companion", JSON.stringify(state));

const screen = document.getElementById("screen");
const toastBox = document.getElementById("toast");

// textContent only, never innerHTML with model output
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.flat().filter(Boolean));
  return node;
}
const button = (label, onclick, cls = "") => el("button", { type: "button", onclick, className: cls }, label);

let toastTimer;
function toast(msg) {
  toastBox.textContent = msg;
  toastBox.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toastBox.hidden = true), 5000);
}

async function api(path, body, raw = false) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "x-passcode": state.passcode, ...(raw ? {} : { "content-type": "application/json" }) },
    body: raw ? body : JSON.stringify({ ...body, profile: { name: state.name, help: state.help } }),
  }).catch(() => null);
  if (res?.ok) return res.json();
  if (!res) toast("No internet. Please check your connection.");
  else if (res.status === 401) toast("Please enter the family passcode in Settings.");
  else toast("The teacher is resting. Please try again after some time.");
  throw new Error("request failed");
}

function speak(text) {
  if (!window.speechSynthesis) return toast("This device cannot read aloud.");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.lang === "en-IN") || voices.find((v) => v.lang.startsWith("en")) || null;
  u.lang = u.voice?.lang || "en-IN";
  u.rate = Number(state.rate);
  speechSynthesis.speak(u);
}
const listen = (text) => button("🔊 Listen", () => speak(text));

let recorder = null;
function micButton(label, lang, onText) {
  const btn = button(label, async () => {
    if (recorder) return recorder.stop();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return toast("Please allow the microphone.");
    }
    window.speechSynthesis?.cancel();
    const chunks = [];
    const rec = (recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 }));
    const timer = setTimeout(() => rec.state === "recording" && rec.stop(), 30000);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      clearTimeout(timer);
      recorder = null;
      stream.getTracks().forEach((t) => t.stop());
      btn.classList.remove("on");
      if (!btn.isConnected) return;
      btn.textContent = "…";
      btn.disabled = true;
      try {
        const { text } = await api(`/api/transcribe?lang=${lang}`, new Blob(chunks), true);
        if (text) onText(text);
        else toast("I could not hear you. Please try again.");
      } catch {}
      btn.textContent = label;
      btn.disabled = false;
    };
    rec.start();
    btn.classList.add("on");
    btn.textContent = "⏹ Stop";
  }, "mic");
  return btn;
}

function practise(sentence) {
  const result = el("p", { hidden: true });
  const mic = micButton("🎤 Say it", "en", (heard) => {
    const score = compareSpeech(sentence, heard);
    result.hidden = false;
    result.className = `card ${score >= 0.8 ? "good" : "bad"}`;
    result.textContent = `${score >= 0.8 ? "Very good! 👏" : "Try once more."} I heard: “${heard}”`;
  });
  return [el("div", { className: "row" }, listen(sentence), mic), result];
}

function markStudied() {
  Object.assign(state, nextStreak(state));
  save();
}


function home() {
  const next = TOPICS.find((t) => !state.done.includes(t));
  const custom = el("input", { placeholder: "e.g. how to order tea", maxLength: 100, ariaLabel: "Your own lesson topic" });
  const studiedToday = state.last === dayKey();
  screen.replaceChildren(
    el("h1", {}, `Namaste${state.name ? " " + state.name : ""} 🙏`),
    el("p", { className: "soft pre" }, "આજે થોડું અંગ્રેજી શીખીએ.\nआज थोड़ी अंग्रेज़ी सीखें।"),
    el("p", { className: "card" }, `🔥 ${state.streak} day${state.streak === 1 ? "" : "s"} in a row${studiedToday ? " · done for today ✅" : ""}`),
    next ? button(`▶ Next lesson: ${next}`, () => openLesson(next), "primary wide") : "",
    el("h2", {}, "Learn anything you like"),
    custom,
    button("Make my lesson", () => custom.value.trim() && openLesson(custom.value.trim()), "wide"),
    el("h2", {}, "All lessons"),
    ...TOPICS.map((t) => button(`${state.done.includes(t) ? "✅" : "📘"} ${t}`, () => openLesson(t), "wide"))
  );
}

async function openLesson(topic, fresh = false) {
  const view = el("div", {}, el("h1", {}, topic), el("p", { className: "card" }, "Your teacher is writing the lesson… ⏳"));
  screen.replaceChildren(button("← Back", home), view);
  scrollTo(0, 0);
  let lesson = !fresh && state.lessons[topic];
  if (!lesson) {
    try {
      lesson = (await api("/api/lesson", { topic })).lesson;
    } catch {
      if (view.isConnected) view.lastChild.replaceWith(button("Try again", () => openLesson(topic, fresh), "primary wide"));
      return;
    }
    state.lessons[topic] = lesson;
    // only keep 30 lessons
    Object.keys(state.lessons).slice(0, -30).forEach((k) => delete state.lessons[k]);
    save();
  }
  if (view.isConnected) showLesson(view, topic, lesson);
}

function showLesson(view, topic, lesson) {
  let answered = 0;
  let correct = 0;
  const finish = el("p", { className: "card good", hidden: true });
  const complete = () => {
    if (!state.done.includes(topic)) state.done.push(topic);
    markStudied();
    finish.hidden = false;
    finish.textContent = `Lesson complete! 🎉 ${correct} of ${lesson.quiz.length} correct.`;
  };

  const wordCard = (w) => {
    const saved = () => state.words.some((x) => x.en.toLowerCase() === w.en.toLowerCase());
    const star = button(saved() ? "⭐ Saved" : "☆ Save", () => {
      if (!saved()) state.words.push({ en: w.en, meaning: w.meaning, box: 0, due: 0 });
      save();
      star.textContent = "⭐ Saved";
    });
    return el("div", { className: "card" },
      el("div", { className: "big" }, w.en),
      w.say ? el("div", { className: "soft" }, w.say) : "",
      el("div", { className: "pre" }, w.meaning),
      el("div", { className: "row" }, listen(w.en), star));
  };

  const quizCard = (q) => {
    const buttons = q.options.map((opt, i) => button(String(opt), () => {
      buttons.forEach((b) => (b.disabled = true));
      buttons[q.answer].className = "good wide";
      if (i === q.answer) correct++;
      else buttons[i].className = "bad wide";
      if (++answered === lesson.quiz.length) complete();
    }, "wide"));
    return el("div", { className: "card" }, el("div", { className: "pre" }, q.question), ...buttons);
  };

  view.replaceChildren(
    el("h1", {}, lesson.title || topic),
    el("p", { className: "pre" }, lesson.intro || ""),
    el("h2", {}, "Words"),
    ...lesson.words.map(wordCard),
    el("h2", {}, "Sentences"),
    ...lesson.sentences.map((s) => el("div", { className: "card" },
      el("div", { className: "big" }, s.en), el("div", { className: "pre" }, s.meaning || ""), ...practise(s.en))),
    lesson.tip ? el("h2", {}, "Tip") : "",
    lesson.tip ? el("p", { className: "card pre" }, lesson.tip) : "",
    lesson.quiz.length ? el("h2", {}, "Quiz") : "",
    ...lesson.quiz.map(quizCard),
    lesson.quiz.length ? "" : button("I finished this lesson", complete, "primary wide"),
    finish,
    button("Make a new version of this lesson", () => openLesson(topic, true), "wide")
  );
}

let waiting = false;
function talk() {
  const log = el("div");
  const input = el("input", { placeholder: "Type here…", maxLength: 500, ariaLabel: "Your message" });
  const scene = el("select", { ariaLabel: "Practice situation" },
    SCENES.map(([label, value]) => el("option", { value, selected: value === state.scene }, label)));
  scene.onchange = () => {
    state.scene = scene.value;
    state.chat = [];
    save();
    talk();
  };

  const bubble = (m) => {
    if (m.role === "user") return el("div", { className: "card bubble me" }, m.content);
    const r = parseReply(m.content);
    return el("div", { className: "card bubble" },
      el("div", { className: "big pre" }, r.en),
      r.help ? el("div", { className: "soft pre" }, r.help) : "",
      r.fix ? el("div", { className: "fix pre" }, `✏️ ${r.fix}`) : "",
      el("div", { className: "row" }, listen(r.en)));
  };
  const draw = () => {
    log.replaceChildren(
      ...(state.chat.length ? state.chat.map(bubble)
        : [el("p", { className: "card pre" }, "Say “Hello” to start. You can speak English, Hindi or Gujarati.")]),
      waiting ? el("p", { className: "soft" }, "Companion is thinking…") : "");
    if (state.chat.length) log.lastElementChild?.scrollIntoView({ block: "nearest" });
  };

  const send = async (text) => {
    if (waiting || !text.trim()) return;
    waiting = true;
    const chat = state.chat;
    chat.push({ role: "user", content: text.trim() });
    input.value = "";
    draw();
    try {
      const { reply } = await api("/api/chat", { messages: chat.slice(-12), scenario: state.scene });
      chat.push({ role: "assistant", content: reply });
      state.chat = state.chat.slice(-40);
      markStudied();
      if (log.isConnected) speak(parseReply(reply).en);
    } catch {
      // give her the message back
      chat.pop();
      input.value = text;
    }
    waiting = false;
    save();
    if (log.isConnected) draw();
    else if (current === "talk") talk();
  };

  const form = el("form", { className: "composer" },
    micButton("🎤", "auto", send), input, el("button", { className: "primary" }, "Send"));
  form.onsubmit = (e) => {
    e.preventDefault();
    send(input.value);
  };

  screen.replaceChildren(
    el("h1", {}, "Talk with Companion"), scene,
    button("Start new chat", () => { state.chat = []; save(); talk(); }, "wide"),
    log, form);
  draw();
}

function myWords() {
  const due = state.words.filter((w) => (w.due || 0) <= Date.now());
  const word = due[0];
  const answer = (ok) => {
    Object.assign(word, review(word, ok));
    markStudied();
    myWords();
  };
  let card;
  if (word) {
    const meaning = el("div", { className: "pre", hidden: true }, word.meaning);
    card = el("div", { className: "card" },
      el("div", { className: "big" }, word.en), meaning,
      el("div", { className: "row" }, listen(word.en), button("Show meaning", () => (meaning.hidden = false))),
      el("div", { className: "row" }, button("I forgot", () => answer(false)), button("I remembered", () => answer(true), "primary")));
  } else {
    card = el("p", { className: "card" }, state.words.length ? "All revised for now. Well done! 🌟" : "Tap ☆ Save on a word in any lesson. It will come here for revision.");
  }
  screen.replaceChildren(
    el("h1", {}, "My words"),
    el("p", { className: "soft" }, `${state.words.length} saved · ${due.length} to revise`),
    card,
    ...state.words.map((w) => el("div", { className: "card" }, el("strong", {}, w.en), el("div", { className: "soft pre" }, w.meaning))));
}

function settings() {
  const name = el("input", { value: state.name, maxLength: 40 });
  const help = el("select", {}, [["both", "Hindi and Gujarati"], ["gu", "ગુજરાતી (Gujarati)"], ["hi", "हिन्दी (Hindi)"]]
    .map(([value, label]) => el("option", { value, selected: value === state.help }, label)));
  const rate = el("select", {}, [["0.6", "Very slow"], ["0.8", "Slow"], ["1", "Normal"]]
    .map(([value, label]) => el("option", { value, selected: value === String(state.rate) }, label)));
  const passcode = el("input", { value: state.passcode, type: "password", autocomplete: "off" });
  screen.replaceChildren(
    el("h1", {}, "Settings"),
    el("label", {}, "Your name", name),
    el("label", {}, "Explain to me in", help),
    el("label", {}, "Speaking speed", rate),
    el("label", {}, "Family passcode (if you set one)", passcode),
    button("Save", () => {
      // lessons are in the old language
      if (help.value !== state.help) state.lessons = {};
      Object.assign(state, { name: name.value.trim(), help: help.value, rate: Number(rate.value), passcode: passcode.value });
      save();
      toast("Saved ✅");
    }, "primary wide"));
}

const screens = { home, talk, words: myWords, settings };
let current = "home";
function show(tab) {
  current = tab;
  if (recorder) recorder.stop();
  window.speechSynthesis?.cancel();
  document.querySelectorAll("nav button").forEach((b) =>
    b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  screens[tab]();
  scrollTo(0, 0);
}
document.querySelectorAll("nav button").forEach((b) => (b.onclick = () => show(b.dataset.tab)));
show("home");

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js");
