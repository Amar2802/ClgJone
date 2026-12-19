import express from "express";
import { protect } from "../middleware/auth.js";
import {
  askFlux,
  runChatAssist,
  FluxNotConfiguredError,
  FluxBusyError,
} from "../services/fluxAiService.js";
import { AiNotConfiguredError, AiBusyError, AiQuotaExceededError } from "../services/aiProvider.js";
import {
  uploadAndIndexDocument,
  listUserDocuments,
  deleteUserDocument,
} from "../services/aiDocumentService.js";
import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, sanitizePublicUser } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

const router = express.Router();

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

const handleAiError = (res, uid, e) => {
  if (e instanceof FluxNotConfiguredError || e instanceof AiNotConfiguredError) {
    return res.status(503).json({ message: "Flux AI isn't switched on yet. Please try again later." });
  }
  if (e instanceof AiQuotaExceededError) {
    return res.status(429).json({ message: e.message });
  }
  logger.error(`Flux AI failed for ${uid}: ${e.message}`);
  if (e instanceof FluxBusyError || e instanceof AiBusyError) {
    return res.status(503).json({ message: e.message });
  }
  const status = e.status === 429 ? 429 : 502;
  return res.status(status).json({
    message:
      status === 429
        ? "Flux is very busy right now. Please try again in a minute."
        : "Flux couldn't answer right now. Please try again.",
  });
};

const persistConversationTurn = async ({ uid, conversationId, userText, assistantResult }) => {
  if (!uid || !conversationId) return null;
  try {
    const db = getFirestoreDb();
    const convRef = db.collection("ai_conversations").doc(conversationId);
    const convSnap = await convRef.get();
    if (!convSnap.exists || convSnap.data()?.userId !== uid) return null;

    const now = FieldValue.serverTimestamp();
    const batch = db.batch();

    if (userText) {
      const userMsgRef = db.collection("ai_messages").doc();
      batch.set(userMsgRef, {
        conversationId,
        userId: uid,
        role: "user",
        text: userText.slice(0, 4000),
        createdAt: now,
      });
    }

    const aiMsgRef = db.collection("ai_messages").doc();
    batch.set(aiMsgRef, {
      conversationId,
      userId: uid,
      role: "flux",
      text: assistantResult.reply,
      toolsUsed: assistantResult.toolsUsed || [],
      roommateCards: assistantResult.roommateCards || [],
      pendingActions: assistantResult.pendingActions || [],
      sources: assistantResult.sources || [],
      followUps: assistantResult.followUps || [],
      createdAt: now,
    });

    const convData = convSnap.data();
    const updates = {
      lastMessage: assistantResult.reply.slice(0, 120),
      updatedAt: now,
    };
    if (!convData.title || convData.title === "New Chat") {
      updates.title = (userText || "New Chat").slice(0, 55);
    }
    batch.update(convRef, updates);
    await batch.commit();
    return aiMsgRef.id;
  } catch (err) {
    logger.warn(`Failed to persist AI turn: ${err.message}`);
    return null;
  }
};

/**
 * POST /api/ai/chat
 */
router.post("/chat", protect, async (req, res) => {
  const wait = checkRateLimit(req.user.uid);
  if (wait) {
    return res.status(429).json({ message: `You're asking a lot! Try again in ${wait} seconds.` });
  }
  const { messages, location, style, language, conversationId, documentIds, useDocuments } = req.body || {};
  const loc =
    location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lon))
      ? { lat: Number(location.lat), lon: Number(location.lon) }
      : null;

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  try {
    const result = await askFlux(
      messages,
      {
        location: loc,
        user: req.user,
        style,
        language,
        documentIds,
        useDocuments: Boolean(useDocuments),
      },
      { signal: controller.signal }
    );
    const lastUser = Array.isArray(messages) ? [...messages].reverse().find((m) => m.role === "user") : null;
    const messageId = await persistConversationTurn({
      uid: req.user.uid,
      conversationId,
      userText: lastUser?.text || "",
      assistantResult: result,
    });
    res.json({ ...result, messageId });
  } catch (e) {
    if (controller.signal.aborted) return;
    return handleAiError(res, req.user.uid, e);
  }
});

/**
 * POST /api/ai/chat/stream (Server-Sent Events)
 */
router.post("/chat/stream", protect, async (req, res) => {
  const wait = checkRateLimit(req.user.uid);
  if (wait) {
    return res.status(429).json({ message: `You're asking a lot! Try again in ${wait} seconds.` });
  }

  const { messages, location, style, language, conversationId, documentIds, useDocuments } = req.body || {};
  const loc =
    location && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lon))
      ? { lat: Number(location.lat), lon: Number(location.lon) }
      : null;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  const sendEvent = (event, data) => {
    if (!res.writableEnded) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    }
  };

  try {
    sendEvent("status", { state: "thinking" });
    const result = await askFlux(
      messages,
      {
        location: loc,
        user: req.user,
        style,
        language,
        documentIds,
        useDocuments: Boolean(useDocuments),
      },
      { signal: controller.signal }
    );

    if (controller.signal.aborted) return;

    // Stream reply in clean word/token chunks for smooth UI rendering
    const tokens = result.reply.match(/\S+\s*/g) || [result.reply];
    const chunkSize = Math.max(1, Math.ceil(tokens.length / 28));
    for (let i = 0; i < tokens.length; i += chunkSize) {
      if (controller.signal.aborted) return;
      sendEvent("chunk", { text: tokens.slice(i, i + chunkSize).join("") });
      await new Promise((r) => setTimeout(r, 15));
    }

    const lastUser = Array.isArray(messages) ? [...messages].reverse().find((m) => m.role === "user") : null;
    const messageId = await persistConversationTurn({
      uid: req.user.uid,
      conversationId,
      userText: lastUser?.text || "",
      assistantResult: result,
    });

    sendEvent("done", { ...result, messageId });
    res.end();
  } catch (e) {
    if (controller.signal.aborted) return;
    sendEvent("error", { message: e.message || "Flux AI failed to respond." });
    res.end();
  }
});

// -------------------------------------------------- Conversation Management ---

router.get("/conversations", protect, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("ai_conversations").where("userId", "==", req.user.uid).get();
    const q = String(req.query.q || "").toLowerCase().trim();
    let list = snap.docs.map(docToObj);
    if (q) {
      list = list.filter(
        (c) => (c.title || "").toLowerCase().includes(q) || (c.lastMessage || "").toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
    });
    res.json({ conversations: list.slice(0, 50) });
  } catch (err) {
    next(err);
  }
});

router.post("/conversations", protect, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const now = FieldValue.serverTimestamp();
    const title = String(req.body?.title || "New Chat").trim().slice(0, 80) || "New Chat";
    const ref = await db.collection("ai_conversations").add({
      userId: req.user.uid,
      title,
      pinned: false,
      lastMessage: "",
      createdAt: now,
      updatedAt: now,
    });
    const snap = await ref.get();
    res.status(201).json({ conversation: docToObj(snap) });
  } catch (err) {
    next(err);
  }
});

router.get("/conversations/:id/messages", protect, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const convSnap = await db.collection("ai_conversations").doc(req.params.id).get();
    if (!convSnap.exists || convSnap.data()?.userId !== req.user.uid) {
      res.status(404);
      throw new Error("Conversation not found");
    }
    const snap = await db
      .collection("ai_messages")
      .where("conversationId", "==", req.params.id)
      .where("userId", "==", req.user.uid)
      .get();
    const messages = snap.docs
      .map(docToObj)
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

router.patch("/conversations/:id", protect, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const ref = db.collection("ai_conversations").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.userId !== req.user.uid) {
      res.status(404);
      throw new Error("Conversation not found");
    }
    const updates = { updatedAt: FieldValue.serverTimestamp() };
    if (typeof req.body?.title === "string" && req.body.title.trim()) {
      updates.title = req.body.title.trim().slice(0, 80);
    }
    if (typeof req.body?.pinned === "boolean") {
      updates.pinned = req.body.pinned;
    }
    await ref.update(updates);
    const updated = await ref.get();
    res.json({ conversation: docToObj(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete("/conversations/:id", protect, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const ref = db.collection("ai_conversations").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.userId !== req.user.uid) {
      res.status(404);
      throw new Error("Conversation not found");
    }
    const msgsSnap = await db
      .collection("ai_messages")
      .where("conversationId", "==", req.params.id)
      .where("userId", "==", req.user.uid)
      .get();
    const batch = db.batch();
    msgsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(ref);
    await batch.commit();
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

router.post("/messages/:id/feedback", protect, async (req, res, next) => {
  try {
    const rating = req.body?.rating;
    if (!["up", "down"].includes(rating)) {
      res.status(400);
      throw new Error("Rating must be 'up' or 'down'");
    }
    const db = getFirestoreDb();
    const ref = db.collection("ai_messages").doc(req.params.id);
    const snap = await ref.get();
    if (!snap.exists || snap.data()?.userId !== req.user.uid) {
      res.status(404);
      throw new Error("Message not found");
    }
    await ref.update({ feedback: rating, updatedAt: FieldValue.serverTimestamp() });
    res.json({ success: true, feedback: rating });
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------- PDF Document Intelligence ---

router.get("/documents", protect, async (req, res, next) => {
  try {
    const documents = await listUserDocuments(req.user.uid);
    res.json({ documents });
  } catch (err) {
    next(err);
  }
});

router.post("/documents", protect, async (req, res, next) => {
  try {
    const { fileName, base64 } = req.body || {};
    if (!base64 || typeof base64 !== "string") {
      res.status(400);
      throw new Error("PDF base64 payload is required");
    }
    const cleanB64 = base64.replace(/^data:application\/pdf;base64,/i, "");
    const buffer = Buffer.from(cleanB64, "base64");
    const doc = await uploadAndIndexDocument({
      userId: req.user.uid,
      fileName: fileName || "notes.pdf",
      buffer,
    });
    res.status(201).json({ document: doc });
  } catch (err) {
    res.status(err.status || 400);
    next(err);
  }
});

router.delete("/documents/:id", protect, async (req, res, next) => {
  try {
    const result = await deleteUserDocument(req.user.uid, req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------- Confirmed AI Actions ---

router.post("/confirm-action", protect, async (req, res, next) => {
  try {
    const { actionType, targetId } = req.body || {};
    const uid = req.user.uid;
    const db = getFirestoreDb();

    if (!actionType || !targetId) {
      res.status(400);
      throw new Error("actionType and targetId are required");
    }

    if (actionType === "save_profile") {
      const userRef = db.collection("users").doc(uid);
      const saved = Array.isArray(req.user.savedProfiles) ? req.user.savedProfiles : [];
      if (!saved.includes(targetId)) {
        await userRef.update({ savedProfiles: FieldValue.arrayUnion(targetId), updatedAt: FieldValue.serverTimestamp() });
      }
      return res.json({ success: true, message: "Profile saved!" });
    }

    if (actionType === "send_connection_request") {
      const reqSnap = await db
        .collection("connection_requests")
        .where("fromUserId", "==", uid)
        .where("toUserId", "==", targetId)
        .limit(1)
        .get();
      if (reqSnap.empty) {
        await db.collection("connection_requests").add({
          fromUserId: uid,
          toUserId: targetId,
          status: "pending",
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return res.json({ success: true, message: "Connection request sent!" });
    }

    if (actionType === "join_community") {
      const commRef = db.collection("communities").doc(targetId);
      const commSnap = await commRef.get();
      if (!commSnap.exists) {
        res.status(404);
        throw new Error("Community not found");
      }
      await commRef.update({
        joinRequests: FieldValue.arrayUnion(uid),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return res.json({ success: true, message: "Join request sent to community creator!" });
    }

    if (actionType === "rsvp_event") {
      const eventRef = db.collection("events").doc(targetId);
      const evSnap = await eventRef.get();
      if (!evSnap.exists) {
        res.status(404);
        throw new Error("Event not found");
      }
      await eventRef.update({
        attendees: FieldValue.arrayUnion(uid),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return res.json({ success: true, message: "Registered for event!" });
    }

    res.status(400);
    throw new Error("Unsupported actionType");
  } catch (err) {
    next(err);
  }
});

// -------------------------------------------------- Phase 3: AI in Chat Assist ---

router.post("/chat-assist", protect, async (req, res) => {
  const wait = checkRateLimit(req.user.uid);
  if (wait) {
    return res.status(429).json({ message: `Please wait ${wait}s before using AI assist again.` });
  }

  const { action, text, tone, targetLanguage, messages, peerId, communityId } = req.body || {};
  try {
    const db = getFirestoreDb();
    let peerUser = null;
    if (peerId) {
      const peerSnap = await db.collection("users").doc(String(peerId)).get();
      if (peerSnap.exists) {
        peerUser = sanitizePublicUser(docToObj(peerSnap));
      }
    }
    if (communityId) {
      const commSnap = await db.collection("communities").doc(String(communityId)).get();
      if (commSnap.exists) {
        const members = commSnap.data()?.members || [];
        if (!members.includes(req.user.uid) && commSnap.data()?.creator !== req.user.uid) {
          return res.status(403).json({ message: "Join this community before using AI summary." });
        }
      }
    }

    const result = await runChatAssist({
      action,
      text,
      tone,
      targetLanguage,
      messages,
      peerUser,
      currentUser: req.user,
    });
    res.json(result);
  } catch (e) {
    return handleAiError(res, req.user.uid, e);
  }
});

export default router;
