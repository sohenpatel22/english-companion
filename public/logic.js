export function parseReply(text) {
  const out = { en: "", help: "", fix: "" };
  let key = "en";
  for (const line of String(text).split("\n")) {
    const m = line.match(/^\W{0,3}(EN|HELP|FIX)\W{0,2}:\**\s*(.*)$/i);
    if (m) key = m[1].toLowerCase();
    const part = (m ? m[2] : line).trim();
    if (part) out[key] += (out[key] ? "\n" : "") + part;
  }
  return out;
}

const words = (s) => s.toLowerCase().replace(/[’']/g, "").match(/[a-z0-9]+/g) || [];

export function compareSpeech(target, heard) {
  const said = words(heard);
  const want = words(target);
  let from = 0;
  let hits = 0;
  for (const w of want) {
    const i = said.indexOf(w, from);
    if (i >= 0) { hits++; from = i + 1; }
  }
  return want.length ? hits / want.length : 0;
}

const DAY = 86_400_000;
const GAPS = [0, 1, 2, 4, 7, 15, 30];

// simple spaced repetition
export function review(word, remembered, now = Date.now()) {
  const box = remembered ? Math.min((word.box || 0) + 1, GAPS.length - 1) : 0;
  return { ...word, box, due: now + GAPS[box] * DAY };
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function nextStreak({ streak = 0, last = "" }, now = new Date()) {
  const today = dayKey(now);
  if (last === today) return { streak, last };
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  return { streak: last === dayKey(y) ? streak + 1 : 1, last: today };
}
