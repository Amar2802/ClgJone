import userRepository from "../repositories/userRepository.js";
import logger from "../utils/logger.js";
import { calculateCompletion } from "./profile.js";

// @desc    Get current user profile
// @route   GET /api/users/me
// @access  Private
export const getMe = async (req, res, next) => {
  try {
    const currentUid = req.user.uid || req.user._id;
    const user = await userRepository.findById(currentUid);
    if (user) {
      const userObj = { ...user };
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
    const currentUid = req.user.uid || req.user._id;
    const users = await userRepository.findAll({ excludeUid: currentUid, limit: 100 });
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

    const currentUid = req.user.uid || req.user._id;
    const users = await userRepository.search(query, currentUid);
    res.json(users.slice(0, 20));
  } catch (error) {
    next(error);
  }
};

// @desc    Get study buddies (users at the same college)
// @route   GET /api/users/study-buddies
// @access  Private
export const getStudyBuddies = async (req, res, next) => {
  try {
    const currentUid = req.user.uid || req.user._id;
    const college = (req.user.profile?.college || req.user.college || "").trim().toLowerCase();
    if (!college) {
      res.status(400);
      throw new Error("Please complete your profile college details first");
    }

    const all = await userRepository.findAll({ excludeUid: currentUid, limit: 100 });
    const matching = all.filter((u) => {
      const uCollege = (u.profile?.college || u.college || "").trim().toLowerCase();
      return uCollege && uCollege === college;
    });

    res.json(matching);
  } catch (error) {
    next(error);
  }
};

// @desc    Get specific user profile by ID
// @route   GET /api/users/:userId
// @access  Private
export const getUserById = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!userId) {
      res.status(400);
      throw new Error("User ID is required");
    }

    const user = await userRepository.findById(userId);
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
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!userId) {
      res.status(400);
      throw new Error("Target user ID is required");
    }

    if (userId.toString() === currentUid) {
      res.status(400);
      throw new Error("You cannot save your own profile");
    }

    const currentUser = await userRepository.findById(currentUid);
    if (!currentUser) {
      res.status(404);
      throw new Error("Current user not found");
    }

    const savedProfiles = Array.isArray(currentUser.savedProfiles) ? [...currentUser.savedProfiles] : [];
    const targetStr = userId.toString();
    const isAlreadySaved = savedProfiles.includes(targetStr);

    let updatedSaved;
    if (isAlreadySaved) {
      updatedSaved = savedProfiles.filter((id) => id !== targetStr);
    } else {
      updatedSaved = [...savedProfiles, targetStr];
    }

    await userRepository.update(currentUid, { savedProfiles: updatedSaved });
    logger.info(`User ${currentUid} toggled save for profile ${targetStr}. Saved: ${!isAlreadySaved}`);

    res.json({
      saved: !isAlreadySaved,
      savedProfiles: updatedSaved,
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
    const currentUid = req.user.uid || req.user._id;
    const currentUser = await userRepository.findById(currentUid);
    const savedIds = currentUser?.savedProfiles || [];

    const profiles = [];
    for (const sId of savedIds) {
      const p = await userRepository.findById(sId);
      if (p) profiles.push(p);
    }

    res.json(profiles);
  } catch (error) {
    next(error);
  }
};
