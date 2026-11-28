import express from "express";
import { protect } from "../middleware/auth.js";
import { askFlux, FluxNotConfiguredError, FluxBusyError } from "../services/fluxAiService.js";
import logger from "../utils/logger.js";

const router = express.Router();

// Per-student limit so one person can't use up the free Gemini quota
const WINDOW_MS = 5 * 60 * 1000;
const MAX_PER_WINDOW = 15;
const usage = new Map();

export const checkRateLimit = (uid, now = Date.now()) => {
  const recent = (usage.get(uid) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    usage.set(uid, recent);
    return Math.ceil((WINDOW_MS - (now - recent[0])) / 1000);
  }
  recent.push(now);
  usage.set(uid, recent);
  return 0;
};
export const _resetAiRateLimit = () => usage.clear();

/**
 * POST /api/ai/chat
 * body: { messages: [{ role: "user" | "model", text }], location?: { lat, lon } }
 * -> { reply, toolsUsed }
 */
router.post("/chat", protect, async (req, res) => {
  const wait = checkRateLimit(req.user.uid);
  if (wait) {
    return res.status(429).json({ message: `You're asking a lot! Try again in ${wait} seconds.` });
  }
  const { messages, location } = req.body || {};
  const loc =
    location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lon))
      ? { lat: Number(location.lat), lon: Number(location.lon) }
      : null;
  try {
    const { reply, toolsUsed } = await askFlux(messages, { location: loc });
    res.json({ reply, toolsUsed });
  } catch (e) {
    if (e instanceof FluxNotConfiguredError) {
      return res.status(503).json({ message: "Flux AI isn't switched on yet. Please try again later." });
    }
    logger.error(`Flux AI failed for ${req.user.uid}: ${e.message}`);
    if (e instanceof FluxBusyError) {
      return res.status(503).json({ message: e.message });
    }
    const status = e.status === 429 ? 429 : 502;
    res.status(status).json({
      message: status === 429 ? "Flux is very busy right now. Please try again in a minute." : "Flux couldn't answer right now. Please try again.",
    });
  }
});

export default router;
