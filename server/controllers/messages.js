import mongoose from "mongoose";
import Message from "../models/Message.js";
import User from "../models/User.js";
import Community from "../models/Community.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import {
  syncPersonalMessageToFirestore,
  syncCommunityMessageToFirestore,
} from "../services/firestoreService.js";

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

const emitNotification = async (req, notification) => {
  const io = req.app.get("io");
  if (io && notification?.user) {
    io.to(notification.user.toString()).emit("notification", notification.toJSON());
  }
};

const createNotification = async (req, data) => {
  const notification = await Notification.create(data);
  await emitNotification(req, notification);
  return notification;
};

// @desc    Get personal chat logs between current user and other user
// @route   GET /api/messages/:otherUserId
// @access  Private
export const getChatLogs = async (req, res, next) => {
  try {
    const { otherUserId } = req.params;
    const userId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(otherUserId)) {
      res.status(400);
      throw new Error("Invalid user ID format");
    }

    const filter = {
      chatType: "personal",
      $or: [
        { sender: userId, receiver: otherUserId },
        { sender: otherUserId, receiver: userId },
      ],
    };

    if (req.query.before) {
      filter.createdAt = { $lt: new Date(req.query.before) };
    }

    let query = Message.find(filter)
      .populate("sender", "name profileImage")
      .populate("receiver", "name profileImage");

    const limit = parseInt(req.query.limit, 10);
    if (!isNaN(limit) && limit > 0 && typeof query.limit === "function") {
      query = query.sort({ createdAt: -1 }).limit(limit);
    } else {
      query = query.sort({ createdAt: 1 });
    }

    let messages = typeof query?.lean === "function" ? await query.lean() : await query;
    if (!isNaN(limit) && limit > 0 && Array.isArray(messages)) {
      messages = [...messages].reverse();
    }

    res.json(messages);
  } catch (error) {
    next(error);
  }
};

// @desc    Get community chat logs for the user's college
// @route   GET /api/messages/community
// @access  Private
export const getCommunityChatLogs = async (req, res, next) => {
  try {
    const college = req.user.profile?.college;
    if (!college) {
      res.status(400);
      throw new Error("Complete your college details to access community chat");
    }

    const roomId = normalizeRoomId(college);
    const filter = {
      chatType: "community",
      roomId,
    };

    if (req.query.before) {
      filter.createdAt = { $lt: new Date(req.query.before) };
    }

    let query = Message.find(filter).populate("sender", "name profileImage");

    const limit = parseInt(req.query.limit, 10);
    if (!isNaN(limit) && limit > 0 && typeof query.limit === "function") {
      query = query.sort({ createdAt: -1 }).limit(limit);
    } else {
      query = query.sort({ createdAt: 1 });
    }

    let messages = typeof query?.lean === "function" ? await query.lean() : await query;
    if (!isNaN(limit) && limit > 0 && Array.isArray(messages)) {
      messages = [...messages].reverse();
    }

    res.json({
      roomId,
      college,
      messages,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get media shared in a personal or community chat
// @route   GET /api/messages/media
// @access  Private
export const getChatMedia = async (req, res, next) => {
  try {
    const { scope = "personal", peerId = "" } = req.query;
    const userId = req.user._id;
    const college = req.user.profile?.college || "";

    const filter =
      scope === "community"
        ? { chatType: "community", roomId: normalizeRoomId(college), "media.url": { $exists: true, $ne: "" } }
        : {
            chatType: "personal",
            "media.url": { $exists: true, $ne: "" },
            $or: [
              { sender: userId, receiver: peerId },
              { sender: peerId, receiver: userId },
            ],
          };

    const mediaMessages = await Message.find(filter)
      .populate("sender", "name profileImage")
      .populate("receiver", "name profileImage")
      .sort({ createdAt: -1 });

    res.json(mediaMessages);
  } catch (error) {
    next(error);
  }
};

// @desc    Send a personal message
// @route   POST /api/messages
// @access  Private
export const sendMessage = async (req, res, next) => {
  const startTime = Date.now();
  try {
    const receiverId = req.body.receiverId || req.body.recipient;
    const { content, imageUrl, media } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user._id;

    if (!receiverId) {
      res.status(400);
      throw new Error("Receiver ID is required");
    }

    if (!mongoose.Types.ObjectId.isValid(receiverId)) {
      res.status(400);
      throw new Error("Invalid receiver ID format");
    }

    if (receiverId.toString() === senderId.toString()) {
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

    // Idempotency check: prevent duplicate message persistence on client retry
    if (clientTempId) {
      const existing = await Message.findOne({
        sender: senderId,
        clientTempId,
      })
        .populate("sender", "name profileImage")
        .populate("receiver", "name profileImage");

      if (existing) {
        return res.status(200).json(existing);
      }
    }

    const receiver = await User.findById(receiverId);
    if (!receiver) {
      res.status(404);
      throw new Error("Recipient user not found");
    }

    const message = await Message.create({
      chatType: "personal",
      sender: senderId,
      receiver: receiverId,
      content: trimmedContent,
      imageUrl: normalizedMedia?.url || imageUrl || undefined,
      media: normalizedMedia,
      clientTempId: clientTempId || undefined,
    });

    const populated = await Message.findById(message._id)
      .populate("sender", "name profileImage")
      .populate("receiver", "name profileImage");

    // Asynchronously create and deliver notifications without blocking chat latency
    createNotification(req, {
      user: receiverId,
      type: "message",
      title: "New message",
      body: `${req.user.name} sent you a message`,
      link: `/chat?to=${senderId}`,
      metadata: {
        senderId: senderId.toString(),
        messageId: message._id.toString(),
      },
    }).catch((err) => {
      logger.error("Error creating message notification:", { error: err.message });
    });

    const io = req.app.get("io");
    if (io) {
      const messageJson = typeof populated.toJSON === "function" ? populated.toJSON() : populated;
      if (clientTempId) {
        messageJson.clientTempId = clientTempId;
      }
      io.to(receiverId.toString()).emit("receive_message", messageJson);
      io.to(senderId.toString()).emit("receive_message", messageJson);
      logger.info(
        `Personal message emitted from ${senderId} to ${receiverId} [${Date.now() - startTime}ms]`
      );
    }

    syncPersonalMessageToFirestore(populated, req.user, populated?.receiver || { _id: receiverId }).catch(() => {});

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

// @desc    Send a community message
// @route   POST /api/messages/community
// @access  Private
export const sendCommunityMessage = async (req, res, next) => {
  const startTime = Date.now();
  try {
    const { content, imageUrl, media, communityId, roomId: rawRoomId } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user._id;

    let targetRoomId = rawRoomId;
    if (communityId) {
      const community = await Community.findById(communityId);
      if (!community) {
        res.status(404);
        throw new Error("Community not found");
      }
      const isMember = community.members.some(
        (mId) => mId.toString() === senderId.toString()
      );
      if (!isMember) {
        res.status(403);
        throw new Error("You must join this community to send messages");
      }
      targetRoomId = community._id.toString();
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

    // Idempotency check: prevent duplicate message persistence on client retry
    if (clientTempId) {
      const existing = await Message.findOne({
        sender: senderId,
        clientTempId,
      }).populate("sender", "name profileImage");

      if (existing) {
        return res.status(200).json(existing);
      }
    }

    const message = await Message.create({
      chatType: "community",
      roomId: targetRoomId,
      sender: senderId,
      content: trimmedContent,
      imageUrl: normalizedMedia?.url || imageUrl || undefined,
      media: normalizedMedia,
      clientTempId: clientTempId || undefined,
    });

    const populated = await Message.findById(message._id).populate("sender", "name profileImage");
    const io = req.app.get("io");
    if (io) {
      const messageJson = typeof populated.toJSON === "function" ? populated.toJSON() : populated;
      if (clientTempId) {
        messageJson.clientTempId = clientTempId;
      }
      io.to(`community:${targetRoomId}`).emit("community_message", messageJson);
      logger.info(
        `Community message emitted in room ${targetRoomId} by ${senderId} [${Date.now() - startTime}ms]`
      );
    }

    syncCommunityMessageToFirestore(populated, req.user, targetRoomId).catch(() => {});

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

// @desc    Mark personal messages as read
// @route   PUT /api/messages/read/:senderId
// @access  Private
export const markRead = async (req, res, next) => {
  try {
    const { senderId } = req.params;
    const receiverId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(senderId)) {
      res.status(400);
      throw new Error("Invalid sender ID format");
    }

    await Message.updateMany(
      {
        chatType: "personal",
        sender: senderId,
        receiver: receiverId,
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    const io = req.app.get("io");
    if (io) {
      io.to(senderId.toString()).emit("messages_read", { readerId: receiverId });
    }

    res.json({ message: "Messages marked as read" });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark community messages as read
// @route   PUT /api/messages/community/read
// @access  Private
export const markCommunityRead = async (req, res, next) => {
  try {
    const college = req.user.profile?.college;
    if (!college) {
      res.status(400);
      throw new Error("Complete your college details to use community chat");
    }

    const roomId = normalizeRoomId(college);
    await Message.updateMany(
      {
        chatType: "community",
        roomId,
        sender: { $ne: req.user._id },
        isRead: false,
      },
      { $set: { isRead: true } }
    );

    res.json({ message: "Community messages marked as read" });
  } catch (error) {
    next(error);
  }
};

// @desc    Mock media uploader, kept for backward compatibility
// @route   POST /api/messages/upload
// @access  Private
export const uploadImage = async (req, res, next) => {
  try {
    const images = [
      "https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=800&q=80",
      "https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=800&q=80",
      "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=800&q=80",
      "https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=800&q=80",
    ];
    const randomImage = images[Math.floor(Math.random() * images.length)];
    res.json({
      imageUrl: randomImage,
      media: {
        url: randomImage,
        kind: "image",
        name: "shared-image",
        mimeType: "image/jpeg",
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Clear all messages with a specific user (personal chat)
// @route   DELETE /api/messages/:otherUserId
// @access  Private
export const clearChat = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const otherId = req.params.otherUserId;

    if (!mongoose.Types.ObjectId.isValid(otherId)) {
      res.status(400);
      throw new Error("Invalid user ID format");
    }

    await Message.deleteMany({
      $or: [
        { sender: userId, receiver: otherId },
        { sender: otherId, receiver: userId },
      ],
    });

    res.json({ message: "Chat cleared successfully" });
  } catch (error) {
    logger.error("clearChat error", { error: error.message });
    next(error);
  }
};

// @desc    Get media shared in a conversation with a specific user
// @route   GET /api/messages/media/:otherUserId
// @access  Private
export const getMediaForPeer = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const otherId = req.params.otherUserId;

    if (!mongoose.Types.ObjectId.isValid(otherId)) {
      res.status(400);
      throw new Error("Invalid user ID format");
    }

    const mediaMessages = await Message.find({
      $or: [
        { sender: userId, receiver: otherId },
        { sender: otherId, receiver: userId },
      ],
      "media.url": { $exists: true, $ne: "" },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    res.json(mediaMessages);
  } catch (error) {
    logger.error("getMediaForPeer error", { error: error.message });
    next(error);
  }
};
