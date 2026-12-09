// fake tutor for clicking around without a Cloudflare account
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/worker.js";

const root = fileURLToPath(new URL("../public", import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json" };

const lesson = {
  title: "Greetings (demo)",
  intro: "नमस्ते कहना सीखें।\nનમસ્તે કહેતા શીખો.",
  words: [{ en: "hello", meaning: "नमस्ते\nનમસ્તે", say: "हेलो" }, { en: "morning", meaning: "सुबह\nસવાર", say: "मॉर्निंग" }],
  sentences: [{ en: "How are you?", meaning: "आप कैसे हैं?\nતમે કેમ છો?" }],
  tip: "I के साथ am आता है: I am fine.",
  quiz: [{ question: "सुबह = ?", options: ["night", "morning", "evening"], answer: 1 }],
};

const env = {
  AI: {
    async run(model, input) {
      if (model.includes("whisper")) return { text: "How are you" };
      const isLesson = input.messages[0].content.includes("JSON");
      return { response: isLesson ? JSON.stringify(lesson) : "EN: Hello! I am fine. How are you?\nHELP: नमस्ते! मैं ठीक हूँ। आप कैसे हैं?\nFIX: I am fine. (I के साथ am)" };
    },
  },
  ASSETS: {
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const file = join(root, normalize(path === "/" ? "index.html" : path));
      try {
        return new Response(await readFile(file), { headers: { "content-type": types[extname(file)] || "application/octet-stream" } });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    },
  },
};

createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const request = new Request(`http://localhost${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
  const response = await worker.fetch(request, env);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(8788, "127.0.0.1", () => console.log("Demo (fake teacher): http://localhost:8788"));
