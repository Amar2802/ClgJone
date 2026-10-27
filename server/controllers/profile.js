import User from "../models/User.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { syncUserToFirestore } from "../services/firestoreService.js";

// Helper to calculate profile completion percentage
export const calculateCompletion = (user) => {
  let score = 0;

  // 1. Profile Picture = 10%
  if (user.profileImage && user.profileImage.trim() !== "") {
    score += 10;
  }

  // 2. Basic Information = 25%
  // Fields: Name, Age, Gender, College, Course, Academic Year, City, State
  const basicFields = [
    user.name,
    user.age,
    user.gender,
    user.profile?.college,
    user.profile?.course,
    user.profile?.year,
    user.city,
    user.state
  ];
  const filledBasic = basicFields.filter(field => field !== undefined && field !== null && field.toString().trim() !== "");
  const basicPercentage = Math.round((filledBasic.length / basicFields.length) * 25);
  score += basicPercentage;

  // 3. About Me = 15%
  // Bio + interests/hobbies/languages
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
  // 10 preference fields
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
    user.preferences?.petsPreference
  ];
  const filledPrefs = prefFields.filter(f => f !== undefined && f !== null && f.toString().trim() !== "");
  const prefsPercentage = Math.round((filledPrefs.length / prefFields.length) * 30);
  score += prefsPercentage;

  // 5. Social Links = 10%
  // At least one link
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
  const college = user.profile?.college || "";
  const course = user.profile?.course || "";
  const year = user.profile?.year || "";

  const hasBasicInfo = isStudent
    ? Boolean(user.name && college && course && year)
    : Boolean(user.name && (user.profile?.targetCity || user.city || user.profile?.coachingOrCompany));

  const sleep = user.preferences?.sleepSchedule || user.profile?.sleep_schedule || "";
  const clean = user.preferences?.cleanlinessLevel || user.profile?.cleanliness || "";
  const study = user.preferences?.studyHabits || user.preferences?.studyPreference || user.profile?.study_habits || "";
  const smoke = user.preferences?.smokingPreference || user.profile?.smoking_drinking || "";

  const hasCorePreferences = Boolean(sleep && clean && study && smoke);

  const originalStatus = user.profileCompleted;
  const onboardingComplete = Boolean(hasBasicInfo && hasCorePreferences);
  user.profileCompleted = onboardingComplete;
  
  if (originalStatus !== user.profileCompleted) {
    logger.info(`User ${user.email} profileCompleted status changed to: ${user.profileCompleted}`);
  }
  return user.profileCompleted;
};

// @desc    Get user profile with completion percentage
// @route   GET /api/profile
// @access  Private
export const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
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
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const data = req.body;

    // Top-level basic attributes
    if (data.name !== undefined) user.name = data.name;
    if (data.phone !== undefined) user.phone = data.phone;
    if (data.collegeEmail !== undefined) user.collegeEmail = data.collegeEmail;
    if (data.collegeIdNumber !== undefined) user.collegeIdNumber = data.collegeIdNumber;
    if (data.age !== undefined) user.age = data.age;
    if (data.gender !== undefined) {
      user.gender = data.gender;
      if (user.profile) user.profile.gender = data.gender;
    }
    if (data.city !== undefined) user.city = data.city;
    if (data.state !== undefined) user.state = data.state;
    if (data.bio !== undefined) {
      user.bio = data.bio;
      if (user.profile) user.profile.bio = data.bio;
    }
    if (data.profileImage !== undefined) {
      user.profileImage = data.profileImage;
      if (user.profile) user.profile.profileImage = data.profileImage;
    }
    if (data.coverImage !== undefined) user.coverImage = data.coverImage;
    if (data.interests !== undefined) {
      user.interests = data.interests;
      if (user.preferences) user.preferences.interests = data.interests;
    }
    if (data.hobbies !== undefined) user.hobbies = data.hobbies;
    if (data.languages !== undefined) user.languages = data.languages;
    if (data.userType !== undefined) user.userType = data.userType;
    if (data.accommodationIntent !== undefined) {
      if (Array.isArray(data.accommodationIntent)) {
        const allowed = ["roommate", "room"];
        user.accommodationIntent = Array.from(
          new Set(data.accommodationIntent.filter((item) => allowed.includes(item)))
        );
      }
    }

    // College & Institution Profile attributes (flat or inside data.profile)
    const p = data.profile || {};
    if (data.college !== undefined || p.college !== undefined) user.profile.college = data.college !== undefined ? data.college : p.college;
    if (data.course !== undefined || p.course !== undefined) user.profile.course = data.course !== undefined ? data.course : p.course;
    if (data.year !== undefined || p.year !== undefined) user.profile.year = data.year !== undefined ? data.year : p.year;
    if (data.branch !== undefined || p.branch !== undefined) user.profile.branch = data.branch !== undefined ? data.branch : p.branch;
    if (data.targetCity !== undefined || p.targetCity !== undefined) user.profile.targetCity = data.targetCity !== undefined ? data.targetCity : p.targetCity;
    if (data.flatType !== undefined || p.flatType !== undefined) user.profile.flatType = data.flatType !== undefined ? data.flatType : p.flatType;
    if (data.coachingOrCompany !== undefined || p.coachingOrCompany !== undefined) user.profile.coachingOrCompany = data.coachingOrCompany !== undefined ? data.coachingOrCompany : p.coachingOrCompany;
    if (p.gender !== undefined) {
      user.profile.gender = p.gender;
      user.gender = p.gender;
    }
    if (p.bio !== undefined) {
      user.profile.bio = p.bio;
      user.bio = p.bio;
    }
    if (p.profileImage !== undefined) {
      user.profile.profileImage = p.profileImage;
      user.profileImage = p.profileImage;
    }

    // Preferences attributes (if passed in data.preferences)
    if (data.preferences) {
      const prefs = data.preferences;
      if (prefs.budgetRange !== undefined) user.preferences.budgetRange = prefs.budgetRange;
      if (prefs.preferredLocation !== undefined) user.preferences.preferredLocation = prefs.preferredLocation;
      if (prefs.preferredRoomType !== undefined) user.preferences.preferredRoomType = prefs.preferredRoomType;
      if (prefs.preferredRoommateGender !== undefined) user.preferences.preferredRoommateGender = prefs.preferredRoommateGender;
      if (prefs.foodPreference !== undefined) user.preferences.foodPreference = prefs.foodPreference;
      if (prefs.moveInDate !== undefined) user.preferences.moveInDate = prefs.moveInDate;
      if (prefs.smokingPreference !== undefined) user.preferences.smokingPreference = prefs.smokingPreference;
      if (prefs.drinkingPreference !== undefined) user.preferences.drinkingPreference = prefs.drinkingPreference;
      if (prefs.cleanlinessLevel !== undefined) user.preferences.cleanlinessLevel = prefs.cleanlinessLevel;
      if (prefs.sleepSchedule !== undefined) user.preferences.sleepSchedule = prefs.sleepSchedule;
      if (prefs.studyHabits !== undefined) user.preferences.studyHabits = prefs.studyHabits;
      if (prefs.studyPreference !== undefined) user.preferences.studyPreference = prefs.studyPreference;
      if (prefs.guestPolicy !== undefined) user.preferences.guestPolicy = prefs.guestPolicy;
      if (prefs.petsPreference !== undefined) user.preferences.petsPreference = prefs.petsPreference;
      if (prefs.interests !== undefined) {
        user.preferences.interests = prefs.interests;
        user.interests = prefs.interests;
      }
      if (prefs.accommodationIntent !== undefined && data.accommodationIntent === undefined) {
        if (Array.isArray(prefs.accommodationIntent)) {
          const allowed = ["roommate", "room"];
          user.accommodationIntent = Array.from(
            new Set(prefs.accommodationIntent.filter((item) => allowed.includes(item)))
          );
        }
      }

      if (prefs.sleepSchedule !== undefined) user.profile.sleep_schedule = prefs.sleepSchedule;
      if (prefs.cleanlinessLevel !== undefined) user.profile.cleanliness = prefs.cleanlinessLevel;
      if (prefs.studyHabits !== undefined || prefs.studyPreference !== undefined) {
        user.profile.study_habits = prefs.studyHabits || prefs.studyPreference;
      }
      if (prefs.smokingPreference !== undefined || prefs.drinkingPreference !== undefined) {
        user.profile.smoking_drinking = `${prefs.smokingPreference || "Neither"}/${prefs.drinkingPreference || "Neither"}`;
      }
    }

    // Update social links
    if (data.socialLinks) {
      if (data.socialLinks.linkedin !== undefined) user.socialLinks.linkedin = data.socialLinks.linkedin;
      if (data.socialLinks.instagram !== undefined) user.socialLinks.instagram = data.socialLinks.instagram;
      if (data.socialLinks.portfolio !== undefined) user.socialLinks.portfolio = data.socialLinks.portfolio;
    }

    checkProfileCompletion(user);
    await user.save();
    syncUserToFirestore(user).catch(() => {});

    const completionPercentage = calculateCompletion(user);
    res.json({
      success: true,
      user,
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
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    // Update preferences fields
    const prefs = req.body;
    if (prefs.budgetRange !== undefined) user.preferences.budgetRange = prefs.budgetRange;
    if (prefs.preferredLocation !== undefined) user.preferences.preferredLocation = prefs.preferredLocation;
    if (prefs.preferredRoomType !== undefined) user.preferences.preferredRoomType = prefs.preferredRoomType;
    if (prefs.preferredRoommateGender !== undefined) user.preferences.preferredRoommateGender = prefs.preferredRoommateGender;
    if (prefs.foodPreference !== undefined) user.preferences.foodPreference = prefs.foodPreference;
    if (prefs.moveInDate !== undefined) user.preferences.moveInDate = prefs.moveInDate;
    if (prefs.smokingPreference !== undefined) user.preferences.smokingPreference = prefs.smokingPreference;
    if (prefs.drinkingPreference !== undefined) user.preferences.drinkingPreference = prefs.drinkingPreference;
    if (prefs.cleanlinessLevel !== undefined) user.preferences.cleanlinessLevel = prefs.cleanlinessLevel;
    if (prefs.sleepSchedule !== undefined) user.preferences.sleepSchedule = prefs.sleepSchedule;
    if (prefs.studyHabits !== undefined) user.preferences.studyHabits = prefs.studyHabits;
    if (prefs.studyPreference !== undefined) user.preferences.studyPreference = prefs.studyPreference;
    if (prefs.guestPolicy !== undefined) user.preferences.guestPolicy = prefs.guestPolicy;
    if (prefs.petsPreference !== undefined) user.preferences.petsPreference = prefs.petsPreference;
    if (prefs.interests !== undefined) {
      user.preferences.interests = prefs.interests;
      user.interests = prefs.interests;
    }
    if (prefs.accommodationIntent !== undefined) {
      if (Array.isArray(prefs.accommodationIntent)) {
        const allowed = ["roommate", "room"];
        user.accommodationIntent = Array.from(
          new Set(prefs.accommodationIntent.filter((item) => allowed.includes(item)))
        );
      }
    }

    // Sync sleep schedule, cleanliness, study habits, smoking/drinking back to the legacy user.profile fields for compatibility
    if (prefs.sleepSchedule !== undefined) user.profile.sleep_schedule = prefs.sleepSchedule;
    if (prefs.cleanlinessLevel !== undefined) user.profile.cleanliness = prefs.cleanlinessLevel;
    if (prefs.studyHabits !== undefined || prefs.studyPreference !== undefined) {
      user.profile.study_habits = prefs.studyHabits || prefs.studyPreference;
    }
    if (prefs.smokingPreference !== undefined || prefs.drinkingPreference !== undefined) {
      const smoking = prefs.smokingPreference || "Neither";
      const drinking = prefs.drinkingPreference || "Neither";
      user.profile.smoking_drinking = `${smoking}/${drinking}`;
    }

    checkProfileCompletion(user);
    await user.save();
    syncUserToFirestore(user).catch(() => {});

    const completionPercentage = calculateCompletion(user);
    res.json({
      success: true,
      user,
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
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const privacy = req.body;
    if (privacy.showPhone !== undefined) user.privacySettings.showPhone = privacy.showPhone;
    if (privacy.showEmail !== undefined) user.privacySettings.showEmail = privacy.showEmail;
    if (privacy.showSocials !== undefined) user.privacySettings.showSocials = privacy.showSocials;
    if (privacy.publicProfileVisibility !== undefined) user.privacySettings.publicProfileVisibility = privacy.publicProfileVisibility;

    await user.save();

    res.json({
      user,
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

    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    // If user has a password set, require current password
    if (user.password) {
      if (!currentPassword) {
        res.status(400);
        throw new Error("Current password is required");
      }
      const isMatch = await user.matchPassword(currentPassword);
      if (!isMatch) {
        res.status(400);
        throw new Error("Current password is incorrect");
      }
    }

    user.password = newPassword;
    await user.save();

    logger.info(`Password changed successfully for user: ${user.email}`);
    res.json({ message: "Password updated successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Mock request student verification
// @route   PUT /api/profile/verify
// @access  Private
export const verifyProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    const {
      verificationMethod,
      collegeEmail,
      collegeIdNumber,
      documentUrl,
      documentName,
      notes,
    } = req.body;

    if (collegeEmail !== undefined) {
      user.collegeEmail = collegeEmail;
    }
    if (collegeIdNumber !== undefined) {
      user.collegeIdNumber = collegeIdNumber;
    }
    user.verificationMethod = verificationMethod;
    user.verificationNotes = notes || "";
    user.verificationDocuments = [];

    if (documentUrl) {
      user.verificationDocuments.push({
        label: documentName || verificationMethod,
        url: documentUrl,
        mimeType: "",
      });
    }

    // Automatically set status to verified for submitted student credentials
    user.verificationStatus = "verified";

    const io = req.app.get("io");
    const notification = {
      user: user._id,
      type: "verification",
      title:
        user.verificationStatus === "verified"
          ? "Profile verified"
          : "Verification submitted",
      body:
        user.verificationStatus === "verified"
          ? "Your profile has been verified successfully."
          : "Your verification request is being reviewed.",
      link: "/profile",
      metadata: {
        verificationStatus: user.verificationStatus,
        verificationMethod,
      },
    };
    await user.save();

    if (io) {
      const created = await Notification.create(notification);
      io?.to(user._id.toString()).emit("notification", created.toJSON());
    }

    res.json({
      user,
      message: "Student account verified successfully",
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Upload profile or cover image (supporting mock generation)
// @route   POST /api/profile/image
// @access  Private
export const uploadImage = async (req, res, next) => {
  try {
    const { type, imageUrl } = req.body;
    if (!type || !["profile", "cover"].includes(type)) {
      res.status(400);
      throw new Error("Invalid image type. Must be 'profile' or 'cover'");
    }

    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    let finalImageUrl = imageUrl;
    
    // If no imageUrl is sent, we mock the upload with high quality unsplash links
    if (!finalImageUrl) {
      if (type === "profile") {
        const avatars = [
          "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
          "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=400&q=80"
        ];
        finalImageUrl = avatars[Math.floor(Math.random() * avatars.length)];
      } else {
        const covers = [
          "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1200&q=80",
          "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=1200&q=80",
          "https://images.unsplash.com/photo-1527891751199-7225231a68dd?auto=format&fit=crop&w=1200&q=80"
        ];
        finalImageUrl = covers[Math.floor(Math.random() * covers.length)];
      }
    }

    if (type === "profile") {
      user.profileImage = finalImageUrl;
    } else {
      user.coverImage = finalImageUrl;
    }

    checkProfileCompletion(user);
    await user.save();
    syncUserToFirestore(user).catch(() => {});

    const completionPercentage = calculateCompletion(user);
    res.json({
      user,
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
    const user = await User.findById(req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }

    await User.findByIdAndDelete(req.user._id);
    logger.info(`User account deleted: ${user.email}`);

    res.json({
      message: "Account deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
