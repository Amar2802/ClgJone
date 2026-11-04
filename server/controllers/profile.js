import bcrypt from "bcryptjs";
import userRepository from "../repositories/userRepository.js";
import notificationRepository from "../repositories/notificationRepository.js";
import logger from "../utils/logger.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";

// Helper to calculate profile completion percentage
export const calculateCompletion = (user) => {
  if (!user) return 0;
  let score = 0;

  // 1. Profile Picture = 10%
  if (user.profileImage && user.profileImage.trim() !== "") {
    score += 10;
  }

  // 2. Basic Information = 25%
  const basicFields = [
    user.name,
    user.age,
    user.gender,
    user.profile?.college || user.college,
    user.profile?.course || user.profile?.branch || user.branch,
    user.profile?.year || user.year,
    user.city,
    user.state,
  ];
  const filledBasic = basicFields.filter(
    (field) => field !== undefined && field !== null && field.toString().trim() !== ""
  );
  const basicPercentage = Math.round((filledBasic.length / basicFields.length) * 25);
  score += basicPercentage;

  // 3. About Me = 15%
  let aboutScore = 0;
  if (user.bio && user.bio.trim() !== "") {
    aboutScore += 5;
  }
  if (user.interests && user.interests.length > 0) {
    aboutScore += 5;
  }
  if ((user.hobbies && user.hobbies.length > 0) || (user.languages && user.languages.length > 0)) {
    aboutScore += 5;
  }
  score += aboutScore;

  // 4. Roommate Preferences = 30%
  const prefFields = [
    user.preferences?.budgetRange,
    user.preferences?.preferredLocation,
    user.preferences?.moveInDate,
    user.preferences?.smokingPreference,
    user.preferences?.drinkingPreference,
    user.preferences?.cleanlinessLevel,
    user.preferences?.sleepSchedule,
    user.preferences?.studyHabits,
    user.preferences?.guestPolicy,
    user.preferences?.petsPreference,
  ];
  const filledPrefs = prefFields.filter(
    (f) => f !== undefined && f !== null && f.toString().trim() !== ""
  );
  const prefsPercentage = Math.round((filledPrefs.length / prefFields.length) * 30);
  score += prefsPercentage;

  // 5. Social Links = 10%
  if (
    (user.socialLinks?.linkedin && user.socialLinks.linkedin.trim() !== "") ||
    (user.socialLinks?.instagram && user.socialLinks.instagram.trim() !== "") ||
    (user.socialLinks?.portfolio && user.socialLinks.portfolio.trim() !== "")
  ) {
    score += 10;
  }

  // 6. Verification = 10%
  if (user.verificationStatus === "verified") {
    score += 10;
  }

  return Math.min(score, 100);
};

// Check and mark profileCompleted: true if key information is done
export const checkProfileCompletion = (user) => {
  const isStudent = (user.userType || "Student") === "Student";
  const college = user.profile?.college || user.college || "";
  const course = user.profile?.course || user.profile?.branch || user.branch || "";
  const year = user.profile?.year || user.year || "";

  const hasBasicInfo = isStudent
    ? Boolean(user.name && college && course && year)
    : Boolean(user.name && (user.profile?.targetCity || user.city || user.profile?.coachingOrCompany));

  const sleep = user.preferences?.sleepSchedule || user.sleepSchedule || "";
  const clean = user.preferences?.cleanlinessLevel || user.cleanlinessLevel || "";
  const study = user.preferences?.studyHabits || user.preferences?.studyPreference || "";
  const smoke = user.preferences?.smokingPreference || user.smoking || "";

  const hasCorePreferences = Boolean(sleep && clean && study && smoke);
  const onboardingComplete = Boolean(hasBasicInfo && hasCorePreferences);

  user.profileCompleted = onboardingComplete;
  return onboardingComplete;
};

// @desc    Get user profile with completion percentage
// @route   GET /api/profile
// @access  Private
export const getProfile = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const completionPercentage = calculateCompletion(user);
    res.json({
      success: true,
      user,
      completionPercentage,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update basic profile details
// @route   PUT /api/profile
// @access  Private
export const updateProfile = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const data = req.body;
    const updates = {};
    const updatedProfile = { ...(user.profile || {}) };
    const updatedPreferences = { ...(user.preferences || {}) };
    const updatedSocials = { ...(user.socialLinks || {}) };

    if (data.name !== undefined) updates.name = data.name.trim();
    if (data.phone !== undefined) updates.phone = data.phone.trim();
    if (data.collegeEmail !== undefined) updates.collegeEmail = data.collegeEmail.trim();
    if (data.collegeIdNumber !== undefined) updates.collegeIdNumber = data.collegeIdNumber.trim();
    if (data.age !== undefined) updates.age = Number(data.age);
    if (data.gender !== undefined) {
      updates.gender = data.gender;
      updatedProfile.gender = data.gender;
    }
    if (data.city !== undefined) updates.city = data.city;
    if (data.state !== undefined) updates.state = data.state;
    if (data.bio !== undefined) {
      updates.bio = data.bio;
      updatedProfile.bio = data.bio;
    }
    if (data.profileImage !== undefined) {
      updates.profileImage = data.profileImage;
      updates.avatarUrl = data.profileImage;
      updatedProfile.profileImage = data.profileImage;
    }
    if (data.avatarUrl !== undefined) {
      updates.avatarUrl = data.avatarUrl;
      updates.profileImage = data.avatarUrl;
      updatedProfile.profileImage = data.avatarUrl;
    }
    if (data.coverImage !== undefined) updates.coverImage = data.coverImage;
    if (data.interests !== undefined) {
      updates.interests = data.interests;
      updates.interestTags = data.interests;
      updatedPreferences.interests = data.interests;
    }
    if (data.hobbies !== undefined) updates.hobbies = data.hobbies;
    if (data.languages !== undefined) updates.languages = data.languages;
    if (data.userType !== undefined) updates.userType = data.userType;

    if (data.accommodationIntent !== undefined) {
      if (Array.isArray(data.accommodationIntent)) {
        const allowed = ["roommate", "room"];
        const intents = Array.from(
          new Set(data.accommodationIntent.filter((item) => allowed.includes(item)))
        );
        updates.accommodationIntent = intents;
        updates.isLookingForRoommate = intents.includes("roommate");
      }
    }

    // College & Academic info
    const p = data.profile || {};
    const college = data.college !== undefined ? data.college : p.college;
    if (college !== undefined) {
      updates.college = college;
      updatedProfile.college = college;
    }
    const branch = data.branch !== undefined ? data.branch : (data.course !== undefined ? data.course : (p.branch || p.course));
    if (branch !== undefined) {
      updates.branch = branch;
      updatedProfile.branch = branch;
      updatedProfile.course = branch;
    }
    const year = data.year !== undefined ? data.year : p.year;
    if (year !== undefined) {
      updates.year = year;
      updatedProfile.year = year;
    }

    // Merge nested structures
    updates.profile = updatedProfile;

    if (data.preferences) {
      Object.assign(updatedPreferences, data.preferences);
      updates.preferences = updatedPreferences;
    }

    if (data.socialLinks) {
      Object.assign(updatedSocials, data.socialLinks);
      updates.socialLinks = updatedSocials;
    }

    const tempMerged = { ...user, ...updates };
    updates.profileCompleted = checkProfileCompletion(tempMerged);

    const updatedUser = await userRepository.update(uid, updates);
    const completionPercentage = calculateCompletion(updatedUser);

    res.json({
      success: true,
      user: updatedUser,
      completionPercentage,
      message: "Profile updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update roommate preferences
// @route   PUT /api/profile/preferences
// @access  Private
export const updatePreferences = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const prefs = req.body || {};
    const updatedPreferences = { ...(user.preferences || {}), ...prefs };
    const updates = { preferences: updatedPreferences };

    if (prefs.cleanlinessLevel !== undefined) {
      updates.cleanlinessLevel = Number(prefs.cleanlinessLevel);
    }
    if (prefs.sleepSchedule !== undefined) {
      updates.sleepSchedule = prefs.sleepSchedule;
    }
    if (prefs.smokingPreference !== undefined) {
      updates.smoking = prefs.smokingPreference;
    }
    if (prefs.drinkingPreference !== undefined) {
      updates.drinking = prefs.drinkingPreference;
    }
    if (prefs.preferredRoommateGender !== undefined) {
      updates.preferredGender = prefs.preferredRoommateGender;
    }
    if (prefs.preferredLocation !== undefined) {
      updates.area = prefs.preferredLocation;
    }

    const tempMerged = { ...user, ...updates, preferences: updatedPreferences };
    updates.profileCompleted = checkProfileCompletion(tempMerged);

    const updatedUser = await userRepository.update(uid, updates);
    const completionPercentage = calculateCompletion(updatedUser);

    res.json({
      success: true,
      user: updatedUser,
      completionPercentage,
      message: "Roommate preferences updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update privacy settings
// @route   PUT /api/profile/privacy
// @access  Private
export const updatePrivacy = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const privacy = req.body || {};
    const updatedPrivacy = { ...(user.privacySettings || {}), ...privacy };
    const updatedUser = await userRepository.update(uid, { privacySettings: updatedPrivacy });

    res.json({
      user: updatedUser,
      message: "Privacy settings updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Change password for logged-in user
// @route   PUT /api/profile/change-password
// @access  Private
export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!newPassword || newPassword.length < 6) {
      res.status(400);
      throw new Error("New password must be at least 6 characters long");
    }

    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    if (user.passwordHash) {
      if (!currentPassword) {
        res.status(400);
        throw new Error("Current password is required");
      }
      const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isMatch) {
        res.status(400);
        throw new Error("Current password is incorrect");
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);
    await userRepository.update(uid, { passwordHash });

    // Update in Firebase Auth if available
    if (firebaseAuth && typeof firebaseAuth.updateUser === "function") {
      try {
        await firebaseAuth.updateUser(uid, { password: newPassword });
      } catch (fbErr) {}
    }

    logger.info(`Password changed successfully for user: ${user.email}`);
    res.json({ message: "Password updated successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Student verification
// @route   PUT /api/profile/verify
// @access  Private
export const verifyProfile = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const {
      verificationMethod,
      collegeEmail,
      collegeIdNumber,
      documentUrl,
      notes,
    } = req.body;

    const updates = {
      verificationStatus: "verified",
      verificationMethod: verificationMethod || "id_card",
      verificationNotes: notes || "",
    };

    if (collegeEmail) updates.collegeEmail = collegeEmail;
    if (collegeIdNumber) updates.collegeIdNumber = collegeIdNumber;
    if (documentUrl) {
      updates.collegeIdImageUrl = documentUrl;
      updates.verificationDocuments = [
        { label: verificationMethod || "id_card", url: documentUrl },
      ];
    }

    const updatedUser = await userRepository.update(uid, updates);

    // Create notification
    await notificationRepository.create({
      userId: uid,
      type: "verification",
      title: "Profile verified",
      message: "Your profile has been verified successfully.",
    });

    res.json({
      user: updatedUser,
      message: "Student account verified successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Upload profile or cover image
// @route   POST /api/profile/image
// @access  Private
export const uploadImage = async (req, res, next) => {
  try {
    const { type, imageUrl } = req.body;
    if (!type || !["profile", "cover"].includes(type)) {
      res.status(400);
      throw new Error("Invalid image type. Must be 'profile' or 'cover'");
    }

    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    let finalImageUrl = imageUrl;
    if (!finalImageUrl) {
      if (type === "profile") {
        const avatars = [
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=400&q=80",
        ];
        finalImageUrl = avatars[Math.floor(Math.random() * avatars.length)];
      } else {
        const covers = [
          "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1200&q=80",
          "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=1200&q=80",
          "https://images.unsplash.com/photo-1527891751199-7225231a68dd?auto=format&fit=crop&w=1200&q=80",
        ];
        finalImageUrl = covers[Math.floor(Math.random() * covers.length)];
      }
    }

    const updates = {};
    if (type === "profile") {
      updates.profileImage = finalImageUrl;
      updates.avatarUrl = finalImageUrl;
    } else {
      updates.coverImage = finalImageUrl;
      updates.bannerUrl = finalImageUrl;
    }

    const updatedUser = await userRepository.update(uid, updates);
    const completionPercentage = calculateCompletion(updatedUser);

    res.json({
      user: updatedUser,
      completionPercentage,
      message: `${type === "profile" ? "Profile" : "Cover"} image uploaded successfully`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete user account
// @route   DELETE /api/profile
// @access  Private
export const deleteAccount = async (req, res, next) => {
  try {
    const uid = req.user.uid || req.user._id;
    const user = await userRepository.findById(uid);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    await userRepository.delete(uid);

    if (firebaseAuth && typeof firebaseAuth.deleteUser === "function") {
      try {
        await firebaseAuth.deleteUser(uid);
      } catch (fbErr) {}
    }

    logger.info(`User account deleted: ${user.email} (UID: ${uid})`);
    res.json({ message: "Account deleted successfully" });
  } catch (error) {
    next(error);
  }
};
