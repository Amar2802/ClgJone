// Flux AI: Google Gemini (free tier) + ClgJone tools.
// The API key lives only on the server (GEMINI_API_KEY on Render) - never in
// the website or the mobile app.
import { TOOL_DECLARATIONS, runTool } from "./fluxTools.js";
import logger from "../utils/logger.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
// Free, stable models (Nov 2026). Override with GEMINI_MODEL if Google changes names.
const DEFAULT_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite"];
const MAX_TOOL_ROUNDS = 4;
const MAX_HISTORY = 12;
const MAX_CHARS = 2000;

export const SYSTEM_PROMPT = `You are Flux, the AI assistant inside ClgJone - an app for Indian college students (many at AKTU-affiliated colleges) to find roommates, connect with students, chat, join clubs and find events.

How to answer:
- Be friendly, short and practical. Use Markdown (short paragraphs, bullet lists, bold for key words). Light emoji use is fine.
- Use your tools whenever they fit: nearby hostels/PGs, AKTU notes for a subject, roadmap.sh roadmaps, official documentation, and live college events.
- Only give links that come from tool results or are well-known official sites. Never make up URLs, phone numbers, prices or addresses.
- If a tool returns nothing, say so honestly and give the fallback link it provided.
- For hostels without a place: if the student hasn't shared their location, ask for their area or college.
- For AKTU subjects you may briefly explain what the subject covers, but say syllabus details should be checked on aktu.ac.in.
- You can explain ClgJone features: Roommates (filters + compatibility), Connect requests (chat opens after they accept), Personal/Public/Clubs chats (Public is moderated; clubs need a join request approved by the creator), Events, and uploading notes.
- Help with studies, coding doubts, exam prep, careers and internships. Politely decline anything harmful or unrelated to student life.`;

export class FluxNotConfiguredError extends Error {}

const toContents = (messages) =>
  (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({
      role: m.role === "model" || m.role === "assistant" || m.role === "flux" ? "model" : "user",
      parts: [{ text: m.text.slice(0, MAX_CHARS) }],
    }));

const callGemini = async ({ model, key, contents, fetchImpl }) => {
  const res = await fetchImpl(`${API}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Gemini error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
};

/**
 * messages: [{ role: "user" | "model", text }]  (last one is the new question)
 * ctx: { location?: { lat, lon } }
 */
export const askFlux = async (messages, ctx = {}, { fetchImpl = fetch, key = process.env.GEMINI_API_KEY } = {}) => {
  if (!key) throw new FluxNotConfiguredError("Flux AI isn't set up yet (missing GEMINI_API_KEY).");
  const contents = toContents(messages);
  if (!contents.length || contents[contents.length - 1].role !== "user") {
    throw new Error("Send a question to Flux.");
  }

  const models = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL, ...DEFAULT_MODELS] : DEFAULT_MODELS;
  let lastError;
  for (const model of models) {
    try {
      const convo = [...contents];
      const toolsUsed = [];
      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const data = await callGemini({ model, key, contents: convo, fetchImpl });
        const content = data?.candidates?.[0]?.content;
        const parts = content?.parts || [];
        const calls = parts.filter((p) => p.functionCall);
        if (!calls.length || round === MAX_TOOL_ROUNDS) {
          const text = parts.map((p) => p.text || "").join("").trim();
          return {
            reply: text || "Sorry, I couldn't come up with an answer. Please try asking differently.",
            model,
            toolsUsed,
          };
        }
        // Keep the model's turn exactly as sent (it can carry thought signatures)
        convo.push({ role: "model", parts });
        const responses = [];
        for (const p of calls) {
          const { name, args, id } = p.functionCall;
          toolsUsed.push(name);
          const result = await runTool(name, args, ctx);
          responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { result } } });
        }
        convo.push({ role: "user", parts: responses });
      }
    } catch (e) {
      lastError = e;
      // Try the next model if this one is gone or rate-limited
      if (e.status === 404 || e.status === 429 || e.status === 503) {
        logger.warn(`Flux: ${model} unavailable (${e.status}), trying next model`);
        continue;
      }
      throw e;
    }
  }
  throw lastError || new Error("Flux AI is busy, please try again.");
};
