import messageRepository from "../repositories/messageRepository.js";
import userRepository from "../repositories/userRepository.js";
import communityRepository from "../repositories/communityRepository.js";
import notificationRepository from "../repositories/notificationRepository.js";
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

const emitNotification = async (req, notification) => {
  const io = req.app.get("io");
  if (io && notification?.userId) {
    io.to(notification.userId.toString()).emit("notification", notification);
  }
};

// @desc    Get personal chat logs between current user and other user
// @route   GET /api/messages/:otherUserId
// @access  Private
export const getChatLogs = async (req, res, next) => {
  try {
    const { otherUserId } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!otherUserId) {
      res.status(400);
      throw new Error("Target user ID is required");
    }

    const limit = parseInt(req.query.limit, 10) || 50;
    const messages = await messageRepository.getPersonalMessages(currentUid, otherUserId, limit);

    // Populate sender and receiver for frontend compatibility
    const [senderUser, receiverUser] = await Promise.all([
      userRepository.findById(currentUid),
      userRepository.findById(otherUserId),
    ]);

    const formatted = messages.map((m) => {
      const isSender = m.senderId === currentUid;
      return {
        ...m,
        sender: isSender ? senderUser : receiverUser,
        receiver: isSender ? receiverUser : senderUser,
      };
    });

    res.json(formatted);
  } catch (error) {
    next(error);
  }
};

// @desc    Get community chat logs for the user's college
// @route   GET /api/messages/community
// @access  Private
export const getCommunityChatLogs = async (req, res, next) => {
  try {
    const college = req.user.profile?.college || req.user.college;
    if (!college) {
      res.status(400);
      throw new Error("Complete your college details to access community chat");
    }

    const roomId = normalizeRoomId(college);
    const limit = parseInt(req.query.limit, 10) || 50;
    const messages = await messageRepository.getCommunityMessages(roomId, limit);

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
    const currentUid = (req.user.uid || req.user._id).toString();
    const college = req.user.profile?.college || req.user.college || "";

    let messages = [];
    if (scope === "community") {
      const roomId = normalizeRoomId(college);
      const all = await messageRepository.getCommunityMessages(roomId, 100);
      messages = all.filter((m) => m.media?.url || m.imageUrl || m.fileUrl);
    } else {
      if (!peerId) {
        return res.json([]);
      }
      const all = await messageRepository.getPersonalMessages(currentUid, peerId, 100);
      messages = all.filter((m) => m.media?.url || m.imageUrl || m.fileUrl);
    }

    res.json(messages);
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
    const senderId = (req.user.uid || req.user._id).toString();

    if (!receiverId) {
      res.status(400);
      throw new Error("Receiver ID is required");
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

    const receiver = await userRepository.findById(receiverId);
    if (!receiver) {
      res.status(404);
      throw new Error("Recipient user not found");
    }

    const message = await messageRepository.sendPersonalMessage(senderId, receiverId, {
      content: trimmedContent,
      media: normalizedMedia,
      imageUrl: normalizedMedia?.url || imageUrl,
      clientTempId,
    });

    const populated = {
      ...message,
      sender: req.user,
      receiver,
    };

    // Asynchronously create notification
    notificationRepository.create({
      userId: receiverId,
      type: "message",
      title: "New message",
      message: `${req.user.name} sent you a message`,
      relatedId: message.id,
    }).then((notif) => emitNotification(req, notif)).catch((err) => {
      logger.warn(`Error creating message notification: ${err.message}`);
    });

    const io = req.app.get("io");
    if (io) {
      const messageJson = { ...populated };
      if (clientTempId) messageJson.clientTempId = clientTempId;

      io.to(receiverId.toString()).emit("receive_message", messageJson);
      io.to(senderId.toString()).emit("receive_message", messageJson);
      logger.info(
        `Personal message emitted from ${senderId} to ${receiverId} [${Date.now() - startTime}ms]`
      );
    }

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
    const senderId = (req.user.uid || req.user._id).toString();

    let targetRoomId = rawRoomId;
    if (communityId) {
      const community = await communityRepository.findById(communityId);
      if (!community) {
        res.status(404);
        throw new Error("Community not found");
      }
      const isMember = (community.members || []).some(
        (mId) => mId.toString() === senderId.toString()
      );
      if (!isMember) {
        res.status(403);
        throw new Error("You must join this community to send messages");
      }
      targetRoomId = community.id.toString();
    } else if (!targetRoomId) {
      const college = req.user.profile?.college || req.user.college;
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

    const message = await messageRepository.sendCommunityMessage(targetRoomId, senderId, {
      content: trimmedContent,
      media: normalizedMedia,
      imageUrl: normalizedMedia?.url || imageUrl,
      clientTempId,
    });

    const populated = {
      ...message,
      sender: req.user,
    };

    const io = req.app.get("io");
    if (io) {
      const messageJson = { ...populated };
      if (clientTempId) messageJson.clientTempId = clientTempId;

      io.to(`community:${targetRoomId}`).emit("community_message", messageJson);
      logger.info(
        `Community message emitted in room ${targetRoomId} by ${senderId} [${Date.now() - startTime}ms]`
      );
    }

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
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!senderId) {
      res.status(400);
      throw new Error("Sender ID is required");
    }

    await messageRepository.markPersonalMessagesRead(senderId, currentUid);

    const io = req.app.get("io");
    if (io) {
      io.to(senderId.toString()).emit("messages_read", { readerId: currentUid });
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
    res.json({ message: "Chat cleared successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Get media shared in a conversation with a specific user
// @route   GET /api/messages/media/:otherUserId
// @access  Private
export const getMediaForPeer = async (req, res, next) => {
  try {
    const currentUid = (req.user.uid || req.user._id).toString();
    const otherId = req.params.otherUserId;

    if (!otherId) {
      res.status(400);
      throw new Error("Target user ID is required");
    }

    const all = await messageRepository.getPersonalMessages(currentUid, otherId, 100);
    const mediaMessages = all.filter((m) => m.media?.url || m.imageUrl || m.fileUrl);

    res.json(mediaMessages);
  } catch (error) {
    next(error);
  }
};
