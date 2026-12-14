import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, sanitizeUser, sanitizePublicUser, batchGetUsersMap } from "../utils/firestoreHelpers.js";
import { calculateCompletion } from "./profileController.js";
import logger from "../utils/logger.js";

export const getMe = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userDoc = await db.collection("users").doc(req.user.uid).get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }
    const userObj = sanitizeUser(docToObj(userDoc));
    userObj.completionPercentage = calculateCompletion(userObj);
    res.json(userObj);
  } catch (error) {
    next(error);
  }
};

export const getUsers = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const limit = Math.min(parseInt(req.query.limit, 10) || 100, 200);
    const snap = await db.collection("users").limit(limit).get();

    const users = snap.docs
      .filter((doc) => doc.id !== req.user.uid)
      .map((doc) => docToObj(doc))
      .filter((u) => u.privacySettings?.publicProfileVisibility !== false)
      .map(sanitizePublicUser);

    res.json(users);
  } catch (error) {
    next(error);
  }
};

export const searchUsers = async (req, res, next) => {
  try {
    const query = String(req.query.q || "").trim().toLowerCase();
    if (!query) {
      return res.json([]);
    }

    const db = getFirestoreDb();
    const snap = await db.collection("users").limit(200).get();

    const matches = snap.docs
      .filter((doc) => doc.id !== req.user.uid)
      .map((doc) => docToObj(doc))
      .filter((u) => u.privacySettings?.publicProfileVisibility !== false)
      .map(sanitizePublicUser)
      .filter((u) => {
        const name = (u.name || "").toLowerCase();
        const college = (u.profile?.college || "").toLowerCase();
        const course = (u.profile?.course || "").toLowerCase();
        return name.includes(query) || college.includes(query) || course.includes(query);
      })
      .slice(0, 20);

    res.json(matches);
  } catch (error) {
    next(error);
  }
};

export const getStudyBuddies = async (req, res, next) => {
  try {
    const college = (req.user.profile?.college || "").trim();
    if (!college) {
      res.status(400);
      throw new Error("Please complete your profile college details first");
    }

    const db = getFirestoreDb();
    const snap = await db.collection("users").limit(200).get();
    const target = college.toLowerCase();

    const users = snap.docs
      .filter((doc) => doc.id !== req.user.uid)
      .map((doc) => docToObj(doc))
      .filter((u) => u.privacySettings?.publicProfileVisibility !== false)
      .map(sanitizePublicUser)
      .filter((u) => (u.profile?.college || "").trim().toLowerCase() === target);

    res.json(users);
  } catch (error) {
    next(error);
  }
};

export const getUserById = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!userId || !userId.trim()) {
      res.status(400);
      throw new Error("Invalid user ID");
    }

    const db = getFirestoreDb();
    const doc = await db.collection("users").doc(userId).get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const targetUser = docToObj(doc);
    if (userId !== req.user.uid && targetUser.privacySettings?.publicProfileVisibility === false) {
      res.status(403);
      throw new Error("This profile is private");
    }

    res.json(userId === req.user.uid ? sanitizeUser(targetUser) : sanitizePublicUser(targetUser));
  } catch (error) {
    next(error);
  }
};

export const toggleSaveProfile = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const currentUserId = req.user.uid;

    if (!userId || !userId.trim()) {
      res.status(400);
      throw new Error("Invalid user ID");
    }
    if (userId === currentUserId) {
      res.status(400);
      throw new Error("You cannot save your own profile");
    }

    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(currentUserId);
    const userDoc = await userRef.get();
    const currentUser = docToObj(userDoc);
    const savedProfiles = Array.isArray(currentUser?.savedProfiles) ? currentUser.savedProfiles : [];

    const isAlreadySaved = savedProfiles.includes(userId);
    const nextSaved = isAlreadySaved
      ? savedProfiles.filter((id) => id !== userId)
      : [...savedProfiles, userId];

    await userRef.update({
      savedProfiles: nextSaved,
      updatedAt: FieldValue.serverTimestamp(),
    });

    logger.info(`User ${currentUserId} toggled save for profile ${userId}. Saved: ${!isAlreadySaved}`);
    res.json({
      saved: !isAlreadySaved,
      savedProfiles: nextSaved,
    });
  } catch (error) {
    next(error);
  }
};

export const getSavedProfiles = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userDoc = await db.collection("users").doc(req.user.uid).get();
    const savedIds = userDoc.exists ? userDoc.data()?.savedProfiles || [] : [];
    const usersMap = await batchGetUsersMap(savedIds, db);
    const savedUsers = savedIds.map((id) => usersMap.get(id)).filter(Boolean);
    res.json(savedUsers);
  } catch (error) {
    next(error);
  }
};
