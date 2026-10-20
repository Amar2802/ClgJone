import mongoose from "mongoose";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { calculateCompletion } from "./profile.js";

// @desc    Get current user profile
// @route   GET /api/users/me
// @access  Private
export const getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    if (user) {
      const userObj = typeof user.toObject === "function" ? user.toObject() : { ...user };
      userObj.completionPercentage = calculateCompletion(user);
      res.json(userObj);
    } else {
      res.status(404);
      throw new Error("User not found");
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Get all users except current user
// @route   GET /api/users
// @access  Private
export const getUsers = async (req, res, next) => {
  try {
    const users = await User.find({ _id: { $ne: req.user._id } })
      .select("-password")
      .lean();
    res.json(users);
  } catch (error) {
    next(error);
  }
};

// @desc    Search users by name or college
// @route   GET /api/users/search?q=
// @access  Private
export const searchUsers = async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim();
    if (!query) {
      res.json([]);
      return;
    }

    const escaped = escapeRegExp(query);
    const users = await User.find({
      _id: { $ne: req.user._id },
      $or: [
        { name: { $regex: new RegExp(escaped, "i") } },
        { "profile.college": { $regex: new RegExp(escaped, "i") } },
        { "profile.course": { $regex: new RegExp(escaped, "i") } },
      ],
    })
      .select("-password")
      .limit(20)
      .lean();

    res.json(users);
  } catch (error) {
    next(error);
  }
};

// Helper to escape special characters for regex
const escapeRegExp = (string) => {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};

// @desc    Get study buddies (users at the same college)
// @route   GET /api/users/study-buddies
// @access  Private
export const getStudyBuddies = async (req, res, next) => {
  try {
    const college = req.user.profile?.college;
    if (!college) {
      res.status(400);
      throw new Error("Please complete your profile college details first");
    }
    const escapedCollege = escapeRegExp(college.trim());
    const users = await User.find({
      _id: { $ne: req.user._id },
      "profile.college": { $regex: new RegExp("^" + escapedCollege + "$", "i") }
    })
      .select("-password")
      .lean();
    res.json(users);
  } catch (error) {
    next(error);
  }
};

// @desc    Get specific user profile by ID
// @route   GET /api/users/:userId
// @access  Private
export const getUserById = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.userId)) {
      res.status(400);
      throw new Error("Invalid user ID format");
    }

    const user = await User.findById(req.params.userId)
      .select("-password")
      .lean();
    if (user) {
      res.json(user);
    } else {
      res.status(404);
      throw new Error("User not found");
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle saving a profile bookmark
// @route   POST /api/users/:userId/save
// @access  Private
export const toggleSaveProfile = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user._id;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      res.status(400);
      throw new Error("Invalid user ID format");
    }

    if (userId.toString() === currentUserId.toString()) {
      res.status(400);
      throw new Error("You cannot save your own profile");
    }

    const currentUser = await User.findById(currentUserId);
    const isAlreadySaved = currentUser.savedProfiles.some(
      (id) => id.toString() === userId.toString()
    );

    if (isAlreadySaved) {
      currentUser.savedProfiles = currentUser.savedProfiles.filter(
        (id) => id.toString() !== userId.toString()
      );
    } else {
      currentUser.savedProfiles.push(userId);
    }

    await currentUser.save();
    logger.info(`User ${currentUserId} toggled save for profile ${userId}. Saved: ${!isAlreadySaved}`);

    res.json({
      saved: !isAlreadySaved,
      savedProfiles: currentUser.savedProfiles,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all saved profiles for current user
// @route   GET /api/users/saved
// @access  Private
export const getSavedProfiles = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .populate("savedProfiles", "-password")
      .select("savedProfiles")
      .lean();

    res.json(user?.savedProfiles || []);
  } catch (error) {
    next(error);
  }
};

