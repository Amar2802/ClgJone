import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import {
  docToObj,
  batchGetUsersMap,
  buildPersonalChatId,
  isSafeMediaUrl,
} from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

const normalizeRoomId = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const buildMediaPayload = (payload = {}) => {
  if (!payload || typeof payload !== "object") return undefined;
  if (!payload.url && !payload.imageUrl && !payload.data) return undefined;
  const url = payload.url || payload.imageUrl || payload.data;
  if (!isSafeMediaUrl(url)) return undefined;
  const mimeType = payload.mimeType || payload.type || "";
  const kind =
    payload.kind ||
    (mimeType.startsWith("image/")
      ? "image"
      : mimeType.startsWith("video/")
      ? "video"
      : mimeType.startsWith("audio/")
      ? "audio"
      : "file");

  return {
    url,
    name: payload.name || payload.fileName || "shared-file",
    mimeType,
    size: payload.size || null,
    kind,
  };
};

const emitNotification = (req, notification) => {
  const io = req.app.get("io");
  if (io && notification?.user) {
    io.to(String(notification.user)).emit("notification", notification);
  }
};

const createNotification = async (req, db, data) => {
  const now = FieldValue.serverTimestamp();
  const ref = await db.collection("notifications").add({
    ...data,
    isRead: false,
    createdAt: now,
    updatedAt: now,
  });
  const snap = await ref.get();
  const notif = docToObj(snap);
  emitNotification(req, notif);
  return notif;
};

const formatMessageParticipant = (user, fallbackId) =>
  user
    ? {
        _id: user.uid,
        uid: user.uid,
        name: user.name,
        profileImage: user.profileImage || user.photoURL || "",
      }
    : { _id: fallbackId, uid: fallbackId, name: "Student", profileImage: "" };

const filterAndSortMessages = (docs, query = {}) => {
  let messages = docs.map(docToObj);
  if (query.before) {
    const beforeMs = new Date(query.before).getTime();
    messages = messages.filter((m) => new Date(m.createdAt).getTime() < beforeMs);
  }
  messages.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

  const limit = parseInt(query.limit, 10);
  if (!isNaN(limit) && limit > 0) {
    messages = messages.slice(-limit);
  }
  return messages;
};

export const getChatLogs = async (req, res, next) => {
  try {
    const { otherUserId } = req.params;
    const userId = req.user.uid;

    if (!otherUserId || !otherUserId.trim()) {
      res.status(400);
      throw new Error("Invalid user ID");
    }

    const db = getFirestoreDb();
    const chatId = buildPersonalChatId(userId, otherUserId);
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "personal")
      .where("chatId", "==", chatId)
      .get();

    const messages = filterAndSortMessages(snap.docs, req.query);
    const usersMap = await batchGetUsersMap([userId, otherUserId], db);
    const populated = messages.map((m) => ({
      ...m,
      sender: formatMessageParticipant(usersMap.get(m.sender), m.sender),
      receiver: formatMessageParticipant(usersMap.get(m.receiver), m.receiver),
    }));

    res.json(populated);
  } catch (error) {
    next(error);
  }
};

export const getCommunityChatLogs = async (req, res, next) => {
  try {
    const college = req.user.profile?.college;
    if (!college) {
      res.status(400);
      throw new Error("Complete your college details to access community chat");
    }

    const roomId = normalizeRoomId(college);
    const db = getFirestoreDb();
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "community")
      .where("roomId", "==", roomId)
      .get();

    const messages = filterAndSortMessages(snap.docs, req.query);
    const senderIds = messages.map((m) => m.sender).filter(Boolean);
    const usersMap = await batchGetUsersMap(senderIds, db);
    const populated = messages.map((m) => ({
      ...m,
      sender: formatMessageParticipant(usersMap.get(m.sender), m.sender),
    }));

    res.json({
      roomId,
      college,
      messages: populated,
    });
  } catch (error) {
    next(error);
  }
};

export const getChatMedia = async (req, res, next) => {
  try {
    const { scope = "personal", peerId = "" } = req.query;
    const userId = req.user.uid;
    const college = req.user.profile?.college || "";
    const db = getFirestoreDb();

    let snap;
    if (scope === "community") {
      snap = await db
        .collection("messages")
        .where("chatType", "==", "community")
        .where("roomId", "==", normalizeRoomId(college))
        .get();
    } else {
      const chatId = buildPersonalChatId(userId, peerId);
      snap = await db
        .collection("messages")
        .where("chatType", "==", "personal")
        .where("chatId", "==", chatId)
        .get();
    }

    const mediaMessages = snap.docs
      .map(docToObj)
      .filter((m) => Boolean(m.media?.url || m.imageUrl))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    res.json(mediaMessages);
  } catch (error) {
    next(error);
  }
};

export const sendMessage = async (req, res, next) => {
  const startTime = Date.now();
  try {
    const receiverId = req.body.receiverId || req.body.recipient;
    const { content, imageUrl, media } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user.uid;

    if (!receiverId || typeof receiverId !== "string" || !receiverId.trim()) {
      res.status(400);
      throw new Error("Receiver ID is required");
    }
    if (receiverId === senderId) {
      res.status(400);
      throw new Error("You cannot send a message to yourself");
    }

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    const normalizedMedia = buildMediaPayload(
      media || (imageUrl ? { url: imageUrl, kind: "image" } : undefined)
    );

    if (!trimmedContent && !normalizedMedia) {
      res.status(400);
      throw new Error("Message content or media is required");
    }

    const db = getFirestoreDb();

    if (clientTempId) {
      const existingSnap = await db
        .collection("messages")
        .where("sender", "==", senderId)
        .where("clientTempId", "==", clientTempId)
        .limit(1)
        .get();

      if (!existingSnap.empty) {
        const existing = docToObj(existingSnap.docs[0]);
        return res.status(200).json(existing);
      }
    }

    const receiverDoc = await db.collection("users").doc(receiverId).get();
    if (!receiverDoc.exists) {
      res.status(404);
      throw new Error("Recipient user not found");
    }
    const receiverUser = docToObj(receiverDoc);

    // Enforce block relationships on the server
    const myBlocked = Array.isArray(req.user.blockedUsers) ? req.user.blockedUsers : [];
    const theirBlocked = Array.isArray(receiverUser.blockedUsers) ? receiverUser.blockedUsers : [];
    if (myBlocked.includes(receiverId) || theirBlocked.includes(senderId)) {
      res.status(403);
      throw new Error("Messaging is blocked between these users");
    }

    const chatId = buildPersonalChatId(senderId, receiverId);
    const now = FieldValue.serverTimestamp();

    const msgRef = await db.collection("messages").add({
      chatType: "personal",
      chatId,
      sender: senderId,
      receiver: receiverId,
      participants: [senderId, receiverId],
      content: trimmedContent,
      imageUrl: normalizedMedia?.url || imageUrl || "",
      media: normalizedMedia || null,
      isRead: false,
      readBy: [senderId],
      clientTempId: clientTempId || null,
      createdAt: now,
      updatedAt: now,
    });

    const [, createdSnap] = await Promise.all([
      db.collection("chats").doc(chatId).set(
        {
          chatId,
          chatType: "personal",
          participants: [senderId, receiverId],
          lastMessage: trimmedContent || (normalizedMedia ? `[${normalizedMedia.kind}]` : ""),
          lastMessageAt: now,
          updatedAt: now,
        },
        { merge: true }
      ),
      msgRef.get(),
    ]);
    const populated = {
      ...docToObj(createdSnap),
      sender: {
        _id: senderId,
        uid: senderId,
        name: req.user.name,
        profileImage: req.user.profileImage || req.user.photoURL || "",
      },
      receiver: {
        _id: receiverId,
        uid: receiverId,
        name: receiverUser.name || "",
        profileImage: receiverUser.profileImage || receiverUser.photoURL || "",
      },
    };

    createNotification(req, db, {
      user: receiverId,
      type: "message",
      title: "New message",
      body: `${req.user.name} sent you a message`,
      link: `/chat?to=${senderId}`,
      metadata: {
        senderId,
        messageId: populated._id,
      },
    }).catch((err) => {
      logger.error("Error creating message notification:", { error: err.message });
    });

    const io = req.app.get("io");
    if (io) {
      io.to(receiverId).emit("receive_message", populated);
      io.to(senderId).emit("receive_message", populated);
      logger.info(
        `Personal message emitted from ${senderId} to ${receiverId} [${Date.now() - startTime}ms]`
      );
    }

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

export const sendCommunityMessage = async (req, res, next) => {
  const startTime = Date.now();
  try {
    const { content, imageUrl, media, communityId, roomId: rawRoomId } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user.uid;
    const db = getFirestoreDb();

    let targetRoomId = rawRoomId;
    if (communityId) {
      const commDoc = await db.collection("communities").doc(communityId).get();
      if (!commDoc.exists) {
        res.status(404);
        throw new Error("Community not found");
      }
      const members = commDoc.data()?.members || [];
      if (!members.includes(senderId)) {
        res.status(403);
        throw new Error("You must join this community to send messages");
      }
      targetRoomId = commDoc.id;
    } else if (!targetRoomId) {
      const college = req.user.profile?.college;
      if (!college) {
        res.status(400);
        throw new Error("Community ID or college details required");
      }
      targetRoomId = normalizeRoomId(college);
    }

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    const normalizedMedia = buildMediaPayload(
      media || (imageUrl ? { url: imageUrl, kind: "image" } : undefined)
    );

    if (!trimmedContent && !normalizedMedia) {
      res.status(400);
      throw new Error("Message content or media is required");
    }

    if (clientTempId) {
      const existingSnap = await db
        .collection("messages")
        .where("sender", "==", senderId)
        .where("clientTempId", "==", clientTempId)
        .limit(1)
        .get();

      if (!existingSnap.empty) {
        return res.status(200).json(docToObj(existingSnap.docs[0]));
      }
    }

    const now = FieldValue.serverTimestamp();
    const msgRef = await db.collection("messages").add({
      chatType: "community",
      chatId: targetRoomId,
      roomId: targetRoomId,
      sender: senderId,
      content: trimmedContent,
      imageUrl: normalizedMedia?.url || imageUrl || "",
      media: normalizedMedia || null,
      isRead: false,
      readBy: [senderId],
      clientTempId: clientTempId || null,
      createdAt: now,
      updatedAt: now,
    });

    const createdSnap = await msgRef.get();
    const populated = {
      ...docToObj(createdSnap),
      sender: {
        _id: senderId,
        uid: senderId,
        name: req.user.name,
        profileImage: req.user.profileImage || req.user.photoURL || "",
      },
    };

    const io = req.app.get("io");
    if (io) {
      io.to(`community:${targetRoomId}`).emit("community_message", populated);
      logger.info(
        `Community message emitted in room ${targetRoomId} by ${senderId} [${Date.now() - startTime}ms]`
      );
    }

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

export const markRead = async (req, res, next) => {
  try {
    const { senderId } = req.params;
    const receiverId = req.user.uid;

    if (!senderId || !senderId.trim()) {
      res.status(400);
      throw new Error("Invalid sender ID");
    }

    const db = getFirestoreDb();
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "personal")
      .where("sender", "==", senderId)
      .where("receiver", "==", receiverId)
      .where("isRead", "==", false)
      .get();

    if (!snap.empty) {
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        batch.update(doc.ref, {
          isRead: true,
          readBy: FieldValue.arrayUnion(receiverId),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const io = req.app.get("io");
    if (io) {
      io.to(senderId).emit("messages_read", { readerId: receiverId });
    }

    res.json({ message: "Messages marked as read" });
  } catch (error) {
    next(error);
  }
};

export const markCommunityRead = async (req, res, next) => {
  try {
    const college = req.user.profile?.college;
    if (!college) {
      res.status(400);
      throw new Error("Complete your college details to use community chat");
    }

    const roomId = normalizeRoomId(college);
    const db = getFirestoreDb();
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "community")
      .where("roomId", "==", roomId)
      .where("isRead", "==", false)
      .get();

    if (!snap.empty) {
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        if (doc.data()?.sender !== req.user.uid) {
          batch.update(doc.ref, {
            isRead: true,
            readBy: FieldValue.arrayUnion(req.user.uid),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
      await batch.commit();
    }

    res.json({ message: "Community messages marked as read" });
  } catch (error) {
    next(error);
  }
};

export const uploadImage = async (req, res, next) => {
  try {
    const normalizedMedia = buildMediaPayload(req.body);
    if (!normalizedMedia) {
      res.status(400);
      throw new Error("Media URL or data payload is required");
    }

    res.json({
      imageUrl: normalizedMedia.url,
      media: normalizedMedia,
    });
  } catch (error) {
    next(error);
  }
};

export const clearChat = async (req, res, next) => {
  try {
    const userId = req.user.uid;
    const otherId = req.params.otherUserId;

    if (!otherId || !otherId.trim()) {
      res.status(400);
      throw new Error("Invalid user ID");
    }

    const db = getFirestoreDb();
    const chatId = buildPersonalChatId(userId, otherId);
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "personal")
      .where("chatId", "==", chatId)
      .get();

    if (!snap.empty) {
      const batch = db.batch();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }

    res.json({ message: "Chat cleared successfully" });
  } catch (error) {
    logger.error("clearChat error", { error: error.message });
    next(error);
  }
};

export const getMediaForPeer = async (req, res, next) => {
  try {
    const userId = req.user.uid;
    const otherId = req.params.otherUserId;

    if (!otherId || !otherId.trim()) {
      res.status(400);
      throw new Error("Invalid user ID");
    }

    const db = getFirestoreDb();
    const chatId = buildPersonalChatId(userId, otherId);
    const snap = await db
      .collection("messages")
      .where("chatType", "==", "personal")
      .where("chatId", "==", chatId)
      .get();

    const mediaMessages = snap.docs
      .map(docToObj)
      .filter((m) => Boolean(m.media?.url || m.imageUrl))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 50);

    res.json(mediaMessages);
  } catch (error) {
    logger.error("getMediaForPeer error", { error: error.message });
    next(error);
  }
};

// -------------------------------------------------- Enhanced Message Interactions ---

const canAccessMessage = async (db, msg, uid) => {
  if (!msg) return false;
  if (msg.chatType === "personal") {
    return (Array.isArray(msg.participants) && msg.participants.includes(uid)) || msg.sender === uid || msg.receiver === uid;
  }
  if (msg.chatType === "community" && msg.roomId) {
    if (msg.roomId === "global") return true;
    const commDoc = await db.collection("communities").doc(String(msg.roomId)).get();
    if (!commDoc.exists) return true;
    const members = commDoc.data()?.members || [];
    return members.includes(uid) || commDoc.data()?.creator === uid;
  }
  return false;
};

export const reactToMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body || {};
    const uid = req.user.uid;
    if (!emoji || typeof emoji !== "string" || emoji.length > 16) {
      res.status(400);
      throw new Error("Valid emoji is required");
    }

    const db = getFirestoreDb();
    const msgRef = db.collection("messages").doc(messageId);
    const snap = await msgRef.get();
    if (!snap.exists) {
      res.status(404);
      throw new Error("Message not found");
    }

    const msg = docToObj(snap);
    if (!(await canAccessMessage(db, msg, uid))) {
      res.status(403);
      throw new Error("Not authorized to react to this message");
    }

    const reactions = { ...(msg.reactions || {}) };
    const currentList = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
    const idx = currentList.indexOf(uid);
    if (idx >= 0) {
      currentList.splice(idx, 1);
    } else {
      currentList.push(uid);
    }
    if (currentList.length === 0) {
      delete reactions[emoji];
    } else {
      reactions[emoji] = currentList;
    }

    await msgRef.update({ reactions, updatedAt: FieldValue.serverTimestamp() });
    const io = req.app.get("io");
    if (io) {
      const payload = { messageId, reactions, chatId: msg.chatId, roomId: msg.roomId };
      if (msg.chatType === "personal") {
        io.to(String(msg.sender)).emit("message_reaction", payload);
        io.to(String(msg.receiver)).emit("message_reaction", payload);
      } else if (msg.roomId) {
        io.to(`community:${msg.roomId}`).emit("message_reaction", payload);
      }
    }
    res.json({ messageId, reactions });
  } catch (error) {
    next(error);
  }
};

export const editMessageById = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
    const uid = req.user.uid;
    if (!content) {
      res.status(400);
      throw new Error("Updated message content is required");
    }

    const db = getFirestoreDb();
    const msgRef = db.collection("messages").doc(messageId);
    const snap = await msgRef.get();
    if (!snap.exists) {
      res.status(404);
      throw new Error("Message not found");
    }
    const msg = docToObj(snap);
    if (msg.sender !== uid) {
      res.status(403);
      throw new Error("You can only edit your own messages");
    }
    if (msg.isDeleted) {
      res.status(400);
      throw new Error("Deleted messages cannot be edited");
    }

    await msgRef.update({
      content,
      isEdited: true,
      editedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const updated = docToObj(await msgRef.get());
    const io = req.app.get("io");
    if (io) {
      if (msg.chatType === "personal") {
        io.to(String(msg.sender)).emit("message_updated", updated);
        io.to(String(msg.receiver)).emit("message_updated", updated);
      } else if (msg.roomId) {
        io.to(`community:${msg.roomId}`).emit("message_updated", updated);
      }
    }
    res.json(updated);
  } catch (error) {
    next(error);
  }
};

export const deleteMessageById = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const mode = req.query.mode === "everyone" ? "everyone" : "me";
    const uid = req.user.uid;

    const db = getFirestoreDb();
    const msgRef = db.collection("messages").doc(messageId);
    const snap = await msgRef.get();
    if (!snap.exists) {
      res.status(404);
      throw new Error("Message not found");
    }
    const msg = docToObj(snap);
    if (!(await canAccessMessage(db, msg, uid))) {
      res.status(403);
      throw new Error("Not authorized");
    }

    if (mode === "everyone") {
      if (msg.sender !== uid) {
        res.status(403);
        throw new Error("Only the sender can delete for everyone");
      }
      await msgRef.update({
        content: "This message was deleted",
        isDeleted: true,
        media: null,
        imageUrl: "",
        deletedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
      await msgRef.update({
        deletedFor: FieldValue.arrayUnion(uid),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const updated = docToObj(await msgRef.get());
    if (mode === "everyone") {
      const io = req.app.get("io");
      if (io) {
        if (msg.chatType === "personal") {
          io.to(String(msg.sender)).emit("message_updated", updated);
          io.to(String(msg.receiver)).emit("message_updated", updated);
        } else if (msg.roomId) {
          io.to(`community:${msg.roomId}`).emit("message_updated", updated);
        }
      }
    }
    res.json({ deleted: true, mode, message: updated });
  } catch (error) {
    next(error);
  }
};

export const togglePinMessage = async (req, res, next) => {
  try {
    const { messageId } = req.params;
    const uid = req.user.uid;
    const db = getFirestoreDb();
    const msgRef = db.collection("messages").doc(messageId);
    const snap = await msgRef.get();
    if (!snap.exists) {
      res.status(404);
      throw new Error("Message not found");
    }
    const msg = docToObj(snap);
    if (!(await canAccessMessage(db, msg, uid))) {
      res.status(403);
      throw new Error("Not authorized");
    }
    const isPinned = !Boolean(msg.isPinned);
    await msgRef.update({
      isPinned,
      pinnedBy: isPinned ? uid : null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    res.json({ messageId, isPinned });
  } catch (error) {
    next(error);
  }
};

export const getConversationPreferences = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("conversation_preferences").where("userId", "==", req.user.uid).get();
    const prefs = {};
    snap.docs.forEach((d) => {
      const data = docToObj(d);
      if (data.chatKey) prefs[data.chatKey] = data;
    });
    res.json({ preferences: prefs });
  } catch (error) {
    next(error);
  }
};

export const updateConversationPreference = async (req, res, next) => {
  try {
    const { chatKey } = req.params;
    const uid = req.user.uid;
    if (!chatKey || !chatKey.trim()) {
      res.status(400);
      throw new Error("chatKey is required");
    }
    const allowed = {};
    if (typeof req.body?.pinned === "boolean") allowed.pinned = req.body.pinned;
    if (typeof req.body?.archived === "boolean") allowed.archived = req.body.archived;
    if (typeof req.body?.muted === "boolean") allowed.muted = req.body.muted;
    if (typeof req.body?.markedUnread === "boolean") allowed.markedUnread = req.body.markedUnread;
    if (req.body?.clearNow === true) allowed.clearedAt = new Date().toISOString();

    const db = getFirestoreDb();
    const docId = `${uid}_${chatKey}`;
    const ref = db.collection("conversation_preferences").doc(docId);
    await ref.set(
      {
        userId: uid,
        chatKey,
        ...allowed,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    const snap = await ref.get();
    res.json({ preference: docToObj(snap) });
  } catch (error) {
    next(error);
  }
};
