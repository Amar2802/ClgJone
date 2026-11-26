import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import {
  docToObj,
  batchGetUsersMap,
  buildPersonalChatId,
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

    let messages = snap.docs.map(docToObj);
    if (req.query.before) {
      const beforeMs = new Date(req.query.before).getTime();
      messages = messages.filter((m) => new Date(m.createdAt).getTime() < beforeMs);
    }

    messages.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

    const limit = parseInt(req.query.limit, 10);
    if (!isNaN(limit) && limit > 0) {
      messages = messages.slice(-limit);
    }

    const usersMap = await batchGetUsersMap([userId, otherUserId], db);
    const populated = messages.map((m) => {
      const s = usersMap.get(m.sender);
      const r = usersMap.get(m.receiver);
      return {
        ...m,
        sender: s
          ? { _id: s.uid, uid: s.uid, name: s.name, profileImage: s.profileImage || s.photoURL || "" }
          : { _id: m.sender, uid: m.sender, name: "Student", profileImage: "" },
        receiver: r
          ? { _id: r.uid, uid: r.uid, name: r.name, profileImage: r.profileImage || r.photoURL || "" }
          : { _id: m.receiver, uid: m.receiver, name: "Student", profileImage: "" },
      };
    });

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

    let messages = snap.docs.map(docToObj);
    if (req.query.before) {
      const beforeMs = new Date(req.query.before).getTime();
      messages = messages.filter((m) => new Date(m.createdAt).getTime() < beforeMs);
    }
    messages.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

    const limit = parseInt(req.query.limit, 10);
    if (!isNaN(limit) && limit > 0) {
      messages = messages.slice(-limit);
    }

    const senderIds = messages.map((m) => m.sender).filter(Boolean);
    const usersMap = await batchGetUsersMap(senderIds, db);
    const populated = messages.map((m) => {
      const s = usersMap.get(m.sender);
      return {
        ...m,
        sender: s
          ? { _id: s.uid, uid: s.uid, name: s.name, profileImage: s.profileImage || s.photoURL || "" }
          : { _id: m.sender, uid: m.sender, name: "Student", profileImage: "" },
      };
    });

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

    await db.collection("chats").doc(chatId).set(
      {
        chatId,
        chatType: "personal",
        participants: [senderId, receiverId],
        lastMessage: trimmedContent || (normalizedMedia ? `[${normalizedMedia.kind}]` : ""),
        lastMessageAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    const createdSnap = await msgRef.get();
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
