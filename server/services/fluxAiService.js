// Flux AI: Google Gemini (free tier) + ClgJone tools.
// The API key lives only on the server (GEMINI_API_KEY on Render) - never in
// the website or the mobile app.
import { TOOL_DECLARATIONS, runTool } from "./fluxTools.js";
import logger from "../utils/logger.js";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
// Free, stable models (Nov 2026). Override with GEMINI_MODEL if Google changes names.
// Fastest first; the other one is the backup.
const DEFAULT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
// Never leave a student waiting on "typing...": limit each try and the whole answer
const CALL_TIMEOUT_MS = 12000;
const TOOL_TIMEOUT_MS = 20000;
const TOTAL_MS = 40000;
const ANSWER_RESERVE_MS = 6000; // time kept for Gemini to write the answer after a lookup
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
export class FluxBusyError extends Error {}

const toContents = (messages) =>
  (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({
      role: m.role === "model" || m.role === "assistant" || m.role === "flux" ? "model" : "user",
      parts: [{ text: m.text.slice(0, MAX_CHARS) }],
    }));

// Rejects with `status` if `promise` takes longer than `ms` (also aborts the request)
const withTimeout = (promise, ms, message, onTimeout) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      const err = new Error(message);
      err.timedOut = true;
      reject(err);
    }, ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

const callGemini = async ({ model, key, contents, fetchImpl, timeoutMs }) => {
  const controller = new AbortController();
  const request = (async () => {
    const res = await fetchImpl(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `Gemini error ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  })();
  return withTimeout(request, timeoutMs, `${model} took longer than ${timeoutMs}ms`, () => controller.abort());
};

/**
 * messages: [{ role: "user" | "model", text }]  (last one is the new question)
 * ctx: { location?: { lat, lon } }
 */
export const askFlux = async (
  messages,
  ctx = {},
  {
    fetchImpl = fetch,
    key = process.env.GEMINI_API_KEY,
    callTimeoutMs = CALL_TIMEOUT_MS,
    toolTimeoutMs = TOOL_TIMEOUT_MS,
    totalMs = TOTAL_MS,
    toolRunner = runTool,
  } = {}
) => {
  if (!key) throw new FluxNotConfiguredError("Flux AI isn't set up yet (missing GEMINI_API_KEY).");
  const contents = toContents(messages);
  if (!contents.length || contents[contents.length - 1].role !== "user") {
    throw new Error("Send a question to Flux.");
  }

  const deadline = Date.now() + totalMs;
  const remaining = () => deadline - Date.now();
  const preferred = process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : [];
  const models = [...new Set([...preferred, ...DEFAULT_MODELS])];
  // Lookups already done are kept, so switching model doesn't repeat a slow search
  const toolCache = new Map();
  let lastError;

  // Each model once, then the first one again if there is still time
  for (const model of [...models, models[0]]) {
    if (remaining() <= 0) break;
    const startedAt = Date.now();
    try {
      const convo = [...contents];
      const toolsUsed = [];
      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        if (remaining() <= 0) throw Object.assign(new Error("Out of time"), { timedOut: true });
        const data = await callGemini({
          model,
          key,
          contents: convo,
          fetchImpl,
          timeoutMs: Math.min(callTimeoutMs, remaining()),
        });
        const content = data?.candidates?.[0]?.content;
        const parts = content?.parts || [];
        const calls = parts.filter((p) => p.functionCall);
        if (!calls.length || round === MAX_TOOL_ROUNDS) {
          const text = parts.map((p) => p.text || "").join("").trim();
          logger.info(`Flux: ${model} answered in ${Date.now() - startedAt}ms, tools: ${toolsUsed.join(",") || "none"}`);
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
          const cacheKey = `${name}:${JSON.stringify(args || {})}`;
          if (!toolCache.has(cacheKey)) {
            const result = await withTimeout(
              Promise.resolve(toolRunner(name, args, ctx)),
              Math.max(1, Math.min(toolTimeoutMs, remaining() - ANSWER_RESERVE_MS)),
              `${name} took too long`
            ).catch((e) => {
              logger.warn(`Flux tool ${name}: ${e.message}`);
              return { error: "This lookup took too long. Tell the student to try again in a bit." };
            });
            toolCache.set(cacheKey, result);
          }
          responses.push({ functionResponse: { name, ...(id ? { id } : {}), response: { result: toolCache.get(cacheKey) } } });
        }
        convo.push({ role: "user", parts: responses });
      }
    } catch (e) {
      lastError = e;
      // Stalled, gone, rate-limited, overloaded or a network drop: try the next model
      const networkDrop = e.status == null && !e.timedOut && (e.name === "TypeError" || e.name === "AbortError");
      if (e.timedOut || networkDrop || [404, 429, 500, 502, 503, 504].includes(e.status)) {
        logger.warn(`Flux: ${model} failed after ${Date.now() - startedAt}ms (${e.status || e.message}), trying next model`);
        continue;
      }
      throw e;
    }
  }
  if (lastError && !lastError.timedOut) throw lastError;
  throw new FluxBusyError("Flux is busy right now. Please try again in a moment.");
};
