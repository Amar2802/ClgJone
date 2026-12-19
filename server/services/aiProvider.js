import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import logger from "../utils/logger.js";

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta/models";
const OPENAI_API = "https://api.openai.com/v1/chat/completions";
const OPENROUTER_API = "https://openrouter.ai/api/v1/chat/completions";

export const DEFAULT_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const DEFAULT_OPENROUTER_MODEL = "google/gemini-2.0-flash-001";

export class AiNotConfiguredError extends Error {}
export class AiBusyError extends Error {}
export class AiQuotaExceededError extends Error {
  constructor(message) {
    super(message);
    this.status = 429;
  }
}

export const getConfiguredProvider = () => {
  const explicit = (process.env.AI_PROVIDER || "").toLowerCase().trim();
  if (explicit === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (explicit === "openrouter" && process.env.OPENROUTER_API_KEY) return "openrouter";
  if (explicit === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.OPENROUTER_API_KEY) return "openrouter";
  return explicit || "gemini";
};

export const getDailyLimits = () => ({
  maxRequests: Math.max(1, parseInt(process.env.AI_DAILY_REQUEST_LIMIT || "120", 10) || 120),
  maxTokens: Math.max(1000, parseInt(process.env.AI_DAILY_TOKEN_LIMIT || "250000", 10) || 250000),
});

const todayKey = () => new Date().toISOString().slice(0, 10);

export const checkAndTrackDailyUsage = async (uid, { incrementRequest = false } = {}) => {
  if (!uid || process.env.NODE_ENV === "test") return { allowed: true, usedRequests: 0, usedTokens: 0 };
  try {
    const db = getFirestoreDb();
    const docId = `${uid}_${todayKey()}`;
    const ref = db.collection("ai_usage").doc(docId);
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : { requests: 0, totalTokens: 0 };
    const limits = getDailyLimits();

    if ((data.requests || 0) >= limits.maxRequests) {
      throw new AiQuotaExceededError(`Daily Flux AI request limit (${limits.maxRequests}) reached. Please try again tomorrow.`);
    }
    if ((data.totalTokens || 0) >= limits.maxTokens) {
      throw new AiQuotaExceededError("Daily Flux AI token quota reached. Please try again tomorrow.");
    }

    if (incrementRequest) {
      await ref.set(
        {
          userId: uid,
          date: todayKey(),
          requests: FieldValue.increment(1),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    return {
      allowed: true,
      usedRequests: data.requests || 0,
      usedTokens: data.totalTokens || 0,
      limits,
    };
  } catch (err) {
    if (err instanceof AiQuotaExceededError) throw err;
    logger.warn(`AI usage check skipped: ${err.message}`);
    return { allowed: true, usedRequests: 0, usedTokens: 0 };
  }
};

export const recordTokenUsage = async (uid, usage = {}) => {
  if (!uid || process.env.NODE_ENV === "test") return;
  const promptTokens = Number(usage.promptTokens || 0);
  const completionTokens = Number(usage.completionTokens || 0);
  const totalTokens = Number(usage.totalTokens || promptTokens + completionTokens);
  if (totalTokens <= 0) return;

  try {
    const db = getFirestoreDb();
    const docId = `${uid}_${todayKey()}`;
    await db
      .collection("ai_usage")
      .doc(docId)
      .set(
        {
          userId: uid,
          date: todayKey(),
          promptTokens: FieldValue.increment(promptTokens),
          completionTokens: FieldValue.increment(completionTokens),
          totalTokens: FieldValue.increment(totalTokens),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  } catch (err) {
    logger.warn(`Failed to record AI token usage: ${err.message}`);
  }
};

export const withTimeout = (promise, ms, message, onTimeout) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout?.();
      const err = new Error(message);
      err.timedOut = true;
      reject(err);
    }, ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

export const callGeminiGenerate = async ({
  model,
  key,
  systemPrompt,
  contents,
  tools,
  fetchImpl = fetch,
  timeoutMs = 12000,
  signal,
  temperature = 0.6,
  maxOutputTokens = 1400,
}) => {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onParentAbort, { once: true });
  }

  const request = (async () => {
    const body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature, maxOutputTokens },
    };
    if (Array.isArray(tools) && tools.length > 0) {
      body.tools = [{ functionDeclarations: tools }];
    }

    const res = await fetchImpl(`${GEMINI_API}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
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

  try {
    return await withTimeout(request, timeoutMs, `${model} took longer than ${timeoutMs}ms`, () => controller.abort());
  } finally {
    if (signal) signal.removeEventListener("abort", onParentAbort);
  }
};

export const callOpenAICompatible = async ({
  provider = "openai",
  model,
  key,
  systemPrompt,
  messages,
  fetchImpl = fetch,
  timeoutMs = 15000,
  signal,
  temperature = 0.6,
  maxTokens = 1400,
}) => {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onParentAbort, { once: true });
  }

  const url = provider === "openrouter" ? OPENROUTER_API : OPENAI_API;
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
  };
  if (provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.CLIENT_URL || "https://clgjone-web.vercel.app";
    headers["X-Title"] = "ClgJone Flux AI";
  }

  const formattedMessages = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({
      role: m.role === "model" || m.role === "assistant" || m.role === "flux" ? "assistant" : "user",
      content: m.text || m.content || "",
    })),
  ];

  const request = (async () => {
    const res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        messages: formattedMessages,
        temperature,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || `${provider} error ${res.status}`);
      err.status = res.status;
      throw err;
    }
    const text = data?.choices?.[0]?.message?.content || "";
    const usage = data?.usage || {};
    return {
      text: text.trim(),
      usage: {
        promptTokens: usage.prompt_tokens || 0,
        completionTokens: usage.completion_tokens || 0,
        totalTokens: usage.total_tokens || 0,
      },
    };
  })();

  try {
    return await withTimeout(request, timeoutMs, `${model} took longer than ${timeoutMs}ms`, () => controller.abort());
  } finally {
    if (signal) signal.removeEventListener("abort", onParentAbort);
  }
};

export const generateGeminiEmbedding = async (text, { key = process.env.GEMINI_API_KEY, fetchImpl = fetch } = {}) => {
  if (!key || !text) return null;
  try {
    const model = process.env.GEMINI_EMBEDDING_MODEL || "text-embedding-004";
    const res = await fetchImpl(`${GEMINI_API}/${model}:embedContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        content: { parts: [{ text: String(text).slice(0, 4000) }] },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.embedding?.values) ? data.embedding.values : null;
  } catch {
    return null;
  }
};
