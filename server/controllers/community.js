import mongoose from "mongoose";
import Community from "../models/Community.js";
import Message from "../models/Message.js";
import logger from "../utils/logger.js";
import { buildMediaPayload } from "./messages.js";

// @desc    Create a new community
// @route   POST /api/communities
// @access  Private
export const createCommunity = async (req, res, next) => {
  try {
    const { name, description, category, icon } = req.body;

    if (!name || name.trim().length < 2) {
      res.status(400);
      throw new Error("Community name must be at least 2 characters");
    }

    const community = await Community.create({
      name: name.trim(),
      description: description ? description.trim() : "",
      category: category || "General",
      icon: icon || "groups",
      creator: req.user._id,
      members: [req.user._id],
    });

    await community.populate("creator", "name profileImage email");

    res.status(201).json({
      community: {
        ...community.toObject(),
        isMember: true,
        isCreator: true,
        memberCount: 1,
      },
      message: "Community created successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all communities
// @route   GET /api/communities
// @access  Private
export const getCommunities = async (req, res, next) => {
  try {
    const communities = await Community.find()
      .populate("creator", "name profileImage email")
      .sort({ createdAt: -1 })
      .lean();

    const currentUserId = req.user._id.toString();
    const formatted = communities.map((comm) => {
      const isMember = (comm.members || []).some(
        (mId) => mId.toString() === currentUserId
      );
      const isCreator = comm.creator?._id?.toString() === currentUserId;

      return {
        ...comm,
        isMember,
        isCreator,
        memberCount: (comm.members || []).length,
      };
    });

    res.json({ communities: formatted });
  } catch (error) {
    next(error);
  }
};

// @desc    Get community by ID
// @route   GET /api/communities/:id
// @access  Private
export const getCommunityById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id)
      .populate("creator", "name profileImage email")
      .populate("members", "name profileImage email")
      .lean();

    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const currentUserId = req.user._id.toString();
    const isMember = (community.members || []).some(
      (m) => (m._id || m).toString() === currentUserId
    );
    const isCreator = community.creator?._id?.toString() === currentUserId;

    res.json({
      community: {
        ...community,
        isMember,
        isCreator,
        memberCount: (community.members || []).length,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update community details (creator only)
// @route   PUT /api/communities/:id
// @access  Private
export const updateCommunity = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id);

    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    if (community.creator.toString() !== req.user._id.toString()) {
      res.status(403);
      throw new Error("Only the community creator can edit details");
    }

    const { name, description, category, icon } = req.body;
    if (name) community.name = name.trim();
    if (description !== undefined) community.description = description.trim();
    if (category) community.category = category;
    if (icon) community.icon = icon;

    await community.save();
    await community.populate("creator", "name profileImage email");

    const isMember = community.members.some(
      (mId) => mId.toString() === req.user._id.toString()
    );

    res.json({
      community: {
        ...community.toObject(),
        isMember,
        isCreator: true,
        memberCount: community.members.length,
      },
      message: "Community updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete community (creator only)
// @route   DELETE /api/communities/:id
// @access  Private
export const deleteCommunity = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id);

    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    if (community.creator.toString() !== req.user._id.toString()) {
      res.status(403);
      throw new Error("Only the community creator can delete this community");
    }

    await Community.findByIdAndDelete(req.params.id);
    // Delete associated community messages
    await Message.deleteMany({ chatType: "community", roomId: req.params.id });

    res.json({ message: "Community deleted successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Join a community
// @route   POST /api/communities/:id/join
// @access  Private
export const joinCommunity = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id);

    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const isAlreadyMember = community.members.some(
      (mId) => mId.toString() === req.user._id.toString()
    );

    if (!isAlreadyMember) {
      community.members.push(req.user._id);
      await community.save();
    }

    await community.populate("creator", "name profileImage email");
    const isCreator = community.creator?._id?.toString() === req.user._id.toString();

    res.json({
      community: {
        ...community.toObject(),
        isMember: true,
        isCreator,
        memberCount: community.members.length,
      },
      message: "Joined community successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Leave a community
// @route   POST /api/communities/:id/leave
// @access  Private
export const leaveCommunity = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id);

    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    community.members = community.members.filter(
      (mId) => mId.toString() !== req.user._id.toString()
    );
    await community.save();

    await community.populate("creator", "name profileImage email");
    const isCreator = community.creator?._id?.toString() === req.user._id.toString();

    res.json({
      community: {
        ...community.toObject(),
        isMember: false,
        isCreator,
        memberCount: community.members.length,
      },
      message: "Left community successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get messages for a specific community
// @route   GET /api/communities/:id/messages
// @access  Private
export const getCommunityMessages = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const community = await Community.findById(req.params.id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const filter = {
      chatType: "community",
      roomId: community._id.toString(),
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

    res.json(messages);
  } catch (error) {
    next(error);
  }
};

// @desc    Send a message to a specific community
// @route   POST /api/communities/:id/messages
// @access  Private
export const sendCommunityMessageFromCommunityRoute = async (req, res, next) => {
  const startTime = Date.now();
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      res.status(400);
      throw new Error("Invalid community ID format");
    }

    const { content, imageUrl, media } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user._id;

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    const normalizedMedia = buildMediaPayload(
      media || (imageUrl ? { url: imageUrl, kind: "image" } : undefined)
    );

    if (!trimmedContent && !normalizedMedia) {
      res.status(400);
      throw new Error("Message content or media is required");
    }

    const community = await Community.findById(req.params.id);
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

    const targetRoomId = community._id.toString();

    // Idempotency check: prevent duplicate message persistence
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
        `Community message emitted to room ${targetRoomId} by ${senderId} [${Date.now() - startTime}ms]`
      );
    }

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

