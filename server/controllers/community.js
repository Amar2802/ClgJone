import communityRepository from "../repositories/communityRepository.js";
import messageRepository from "../repositories/messageRepository.js";
import userRepository from "../repositories/userRepository.js";
import logger from "../utils/logger.js";
import { buildMediaPayload } from "./messages.js";

// @desc    Create a new community
// @route   POST /api/communities
// @access  Private
export const createCommunity = async (req, res, next) => {
  try {
    const { name, description, category, icon } = req.body;
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!name || name.trim().length < 2) {
      res.status(400);
      throw new Error("Community name must be at least 2 characters");
    }

    const community = await communityRepository.create({
      name: name.trim(),
      description: description ? description.trim() : "",
      category: category || "General",
      icon: icon || "groups",
      creatorId: currentUid,
      creator: currentUid,
      members: [currentUid],
    });

    res.status(201).json({
      community: {
        ...community,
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
    const currentUid = (req.user.uid || req.user._id).toString();
    const communities = await communityRepository.findAll();

    const formatted = communities.map((comm) => {
      const isMember = (comm.members || []).some(
        (mId) => mId.toString() === currentUid
      );
      const isCreator = (comm.creatorId || comm.creator?._id || comm.creator)?.toString() === currentUid;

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
    const { id } = req.params;
    if (!id) {
      res.status(400);
      throw new Error("Community ID is required");
    }

    const community = await communityRepository.findById(id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const currentUid = (req.user.uid || req.user._id).toString();
    const isMember = (community.members || []).some(
      (m) => (m._id || m).toString() === currentUid
    );
    const isCreator = (community.creatorId || community.creator?._id || community.creator)?.toString() === currentUid;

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
    const { id } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    const community = await communityRepository.findById(id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    if ((community.creatorId || community.creator?._id || community.creator)?.toString() !== currentUid) {
      res.status(403);
      throw new Error("Only the community creator can edit details");
    }

    const { name, description, category, icon } = req.body;
    const updates = {};
    if (name) updates.name = name.trim();
    if (description !== undefined) updates.description = description.trim();
    if (category) updates.category = category;
    if (icon) updates.icon = icon;

    const updated = await communityRepository.update(id, updates);
    const isMember = (updated.members || []).some(
      (mId) => mId.toString() === currentUid
    );

    res.json({
      community: {
        ...updated,
        isMember,
        isCreator: true,
        memberCount: (updated.members || []).length,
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
    const { id } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    const community = await communityRepository.findById(id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    if ((community.creatorId || community.creator?._id || community.creator)?.toString() !== currentUid) {
      res.status(403);
      throw new Error("Only the community creator can delete this community");
    }

    await communityRepository.delete(id);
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
    const { id } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    const updated = await communityRepository.addMember(id, currentUid);
    if (!updated) {
      res.status(404);
      throw new Error("Community not found");
    }

    const isCreator = (updated.creatorId || updated.creator?._id || updated.creator)?.toString() === currentUid;

    res.json({
      community: {
        ...updated,
        isMember: true,
        isCreator,
        memberCount: (updated.members || []).length,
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
    const { id } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    const updated = await communityRepository.removeMember(id, currentUid);
    if (!updated) {
      res.status(404);
      throw new Error("Community not found");
    }

    const isCreator = (updated.creatorId || updated.creator?._id || updated.creator)?.toString() === currentUid;

    res.json({
      community: {
        ...updated,
        isMember: false,
        isCreator,
        memberCount: (updated.members || []).length,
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
    const { id } = req.params;
    const community = await communityRepository.findById(id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const limit = parseInt(req.query.limit, 10) || 50;
    const messages = await messageRepository.getCommunityMessages(id, limit);

    res.json(messages);
  } catch (error) {
    next(error);
  }
};

// @desc    Send a message to a specific community
// @route   POST /api/communities/:id/messages
// @access  Private
export const sendCommunityMessage = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { content, media, imageUrl } = req.body;
    const currentUid = (req.user.uid || req.user._id).toString();

    const community = await communityRepository.findById(id);
    if (!community) {
      res.status(404);
      throw new Error("Community not found");
    }

    const isMember = (community.members || []).some(
      (mId) => mId.toString() === currentUid
    );
    if (!isMember) {
      res.status(403);
      throw new Error("You must join this community to send messages");
    }

    const normalizedMedia = buildMediaPayload(
      media || (imageUrl ? { url: imageUrl, kind: "image" } : undefined)
    );

    const message = await messageRepository.sendCommunityMessage(id, currentUid, {
      content,
      media: normalizedMedia,
      imageUrl: normalizedMedia?.url || imageUrl,
    });

    const io = req.app.get("io");
    if (io) {
      io.to(`community:${id}`).emit("community_message", message);
    }

    res.status(201).json(message);
  } catch (error) {
    next(error);
  }
};

export const sendCommunityMessageFromCommunityRoute = sendCommunityMessage;

