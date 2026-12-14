import { getFirestoreDb, getAdminAuth, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, sanitizeUser, isSafeMediaUrl } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

export const calculateCompletion = (user) => {
  if (!user) return 0;
  let score = 0;

  if (user.profileImage && user.profileImage.trim() !== "") {
    score += 10;
  }

  const basicFields = [
    user.name,
    user.age,
    user.gender,
    user.profile?.college,
    user.profile?.course,
    user.profile?.year,
    user.city,
    user.state,
  ];
  const filledBasic = basicFields.filter(
    (field) => field !== undefined && field !== null && field.toString().trim() !== ""
  );
  score += Math.round((filledBasic.length / basicFields.length) * 25);

  let aboutScore = 0;
  if (user.bio && user.bio.trim() !== "") aboutScore += 5;
  if (user.interests && user.interests.length > 0) aboutScore += 5;
  if ((user.hobbies && user.hobbies.length > 0) || (user.languages && user.languages.length > 0)) {
    aboutScore += 5;
  }
  score += aboutScore;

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
  score += Math.round((filledPrefs.length / prefFields.length) * 30);

  if (
    (user.socialLinks?.linkedin && user.socialLinks.linkedin.trim() !== "") ||
    (user.socialLinks?.instagram && user.socialLinks.instagram.trim() !== "") ||
    (user.socialLinks?.portfolio && user.socialLinks.portfolio.trim() !== "")
  ) {
    score += 10;
  }

  if (user.verificationStatus === "verified") {
    score += 10;
  }

  return Math.min(score, 100);
};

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
  const study =
    user.preferences?.studyHabits || user.preferences?.studyPreference || user.profile?.study_habits || "";
  const smoke = user.preferences?.smokingPreference || user.profile?.smoking_drinking || "";

  const hasCorePreferences = Boolean(sleep && clean && study && smoke);
  const onboardingComplete = Boolean(hasBasicInfo && hasCorePreferences);
  user.profileCompleted = onboardingComplete;
  return onboardingComplete;
};

export const getProfile = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userDoc = await db.collection("users").doc(req.user.uid).get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const user = sanitizeUser(docToObj(userDoc));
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

export const updateProfile = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const user = docToObj(userDoc);
    user.profile = { ...(user.profile || {}) };
    user.preferences = { ...(user.preferences || {}) };
    user.socialLinks = { ...(user.socialLinks || {}) };

    const data = req.body;

    if (data.name !== undefined) user.name = data.name;
    if (data.phone !== undefined) user.phone = data.phone;
    if (data.collegeEmail !== undefined) user.collegeEmail = data.collegeEmail;
    if (data.collegeIdNumber !== undefined) user.collegeIdNumber = data.collegeIdNumber;
    if (data.age !== undefined) user.age = data.age;
    if (data.gender !== undefined) {
      user.gender = data.gender;
      user.profile.gender = data.gender;
    }
    if (data.city !== undefined) user.city = data.city;
    if (data.state !== undefined) user.state = data.state;
    if (data.bio !== undefined) {
      user.bio = data.bio;
      user.profile.bio = data.bio;
    }
    if (data.profileImage !== undefined) {
      user.profileImage = data.profileImage;
      user.photoURL = data.profileImage;
      user.profile.profileImage = data.profileImage;
    }
    if (data.coverImage !== undefined) user.coverImage = data.coverImage;
    if (data.interests !== undefined) {
      user.interests = data.interests;
      user.preferences.interests = data.interests;
    }
    if (data.hobbies !== undefined) user.hobbies = data.hobbies;
    if (data.languages !== undefined) user.languages = data.languages;
    if (data.userType !== undefined) user.userType = data.userType;
    if (data.accommodationIntent !== undefined && Array.isArray(data.accommodationIntent)) {
      const allowed = ["roommate", "room"];
      user.accommodationIntent = Array.from(
        new Set(data.accommodationIntent.filter((item) => allowed.includes(item)))
      );
    }

    const p = data.profile || {};
    if (data.college !== undefined || p.college !== undefined) {
      user.profile.college = data.college !== undefined ? data.college : p.college;
    }
    if (data.course !== undefined || p.course !== undefined) {
      user.profile.course = data.course !== undefined ? data.course : p.course;
    }
    if (data.year !== undefined || p.year !== undefined) {
      user.profile.year = data.year !== undefined ? data.year : p.year;
    }
    if (data.branch !== undefined || p.branch !== undefined) {
      user.profile.branch = data.branch !== undefined ? data.branch : p.branch;
    }
    if (data.targetCity !== undefined || p.targetCity !== undefined) {
      user.profile.targetCity = data.targetCity !== undefined ? data.targetCity : p.targetCity;
    }
    if (data.flatType !== undefined || p.flatType !== undefined) {
      user.profile.flatType = data.flatType !== undefined ? data.flatType : p.flatType;
    }
    if (data.coachingOrCompany !== undefined || p.coachingOrCompany !== undefined) {
      user.profile.coachingOrCompany =
        data.coachingOrCompany !== undefined ? data.coachingOrCompany : p.coachingOrCompany;
    }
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
      user.photoURL = p.profileImage;
    }

    if (data.preferences) {
      const prefs = data.preferences;
      const prefKeys = [
        "budgetRange",
        "preferredLocation",
        "preferredRoomType",
        "preferredRoommateGender",
        "foodPreference",
        "moveInDate",
        "smokingPreference",
        "drinkingPreference",
        "cleanlinessLevel",
        "sleepSchedule",
        "studyHabits",
        "studyPreference",
        "guestPolicy",
        "petsPreference",
      ];
      prefKeys.forEach((key) => {
        if (prefs[key] !== undefined) user.preferences[key] = prefs[key];
      });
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

    if (data.socialLinks) {
      if (data.socialLinks.linkedin !== undefined) user.socialLinks.linkedin = data.socialLinks.linkedin;
      if (data.socialLinks.instagram !== undefined) user.socialLinks.instagram = data.socialLinks.instagram;
      if (data.socialLinks.portfolio !== undefined) user.socialLinks.portfolio = data.socialLinks.portfolio;
    }

    checkProfileCompletion(user);
    const { id, _id, createdAt, ...persistData } = user;
    await userRef.set(
      {
        ...persistData,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    const updatedDoc = await userRef.get();
    const updatedUser = sanitizeUser(docToObj(updatedDoc));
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

export const updatePreferences = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const user = docToObj(userDoc);
    user.profile = { ...(user.profile || {}) };
    user.preferences = { ...(user.preferences || {}) };

    const prefs = req.body;
    const prefKeys = [
      "budgetRange",
      "preferredLocation",
      "preferredRoomType",
      "preferredRoommateGender",
      "foodPreference",
      "moveInDate",
      "smokingPreference",
      "drinkingPreference",
      "cleanlinessLevel",
      "sleepSchedule",
      "studyHabits",
      "studyPreference",
      "guestPolicy",
      "petsPreference",
    ];
    prefKeys.forEach((key) => {
      if (prefs[key] !== undefined) user.preferences[key] = prefs[key];
    });
    if (prefs.interests !== undefined) {
      user.preferences.interests = prefs.interests;
      user.interests = prefs.interests;
    }
    if (prefs.accommodationIntent !== undefined && Array.isArray(prefs.accommodationIntent)) {
      const allowed = ["roommate", "room"];
      user.accommodationIntent = Array.from(
        new Set(prefs.accommodationIntent.filter((item) => allowed.includes(item)))
      );
    }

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
    await userRef.update({
      preferences: user.preferences,
      profile: user.profile,
      interests: user.interests || [],
      accommodationIntent: user.accommodationIntent || [],
      profileCompleted: user.profileCompleted,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedDoc = await userRef.get();
    const updatedUser = sanitizeUser(docToObj(updatedDoc));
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

export const updatePrivacy = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const user = docToObj(userDoc);
    const privacySettings = { ...(user.privacySettings || {}) };
    const privacy = req.body;
    if (privacy.showPhone !== undefined) privacySettings.showPhone = Boolean(privacy.showPhone);
    if (privacy.showEmail !== undefined) privacySettings.showEmail = Boolean(privacy.showEmail);
    if (privacy.showSocials !== undefined) privacySettings.showSocials = Boolean(privacy.showSocials);
    if (privacy.publicProfileVisibility !== undefined) {
      privacySettings.publicProfileVisibility = Boolean(privacy.publicProfileVisibility);
    }

    await userRef.update({
      privacySettings,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedDoc = await userRef.get();
    res.json({
      user: sanitizeUser(docToObj(updatedDoc)),
      message: "Privacy settings updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const verifyProfile = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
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

    const normalizedCollegeEmail = (collegeEmail || "").trim().toLowerCase();
    const isInstitutionalEmail =
      normalizedCollegeEmail.endsWith(".edu") ||
      normalizedCollegeEmail.endsWith(".edu.in") ||
      normalizedCollegeEmail.endsWith(".ac.in");

    const verificationDocuments = documentUrl
      ? [
          {
            label: documentName || verificationMethod || "Student ID",
            url: documentUrl,
            mimeType: "",
          },
        ]
      : [];

    const verificationStatus = isInstitutionalEmail || documentUrl ? "verified" : "pending";

    await userRef.update({
      collegeEmail: normalizedCollegeEmail,
      collegeIdNumber: (collegeIdNumber || "").trim(),
      verificationMethod: verificationMethod || "college-email",
      verificationNotes: notes || "",
      verificationDocuments,
      verificationStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const notifData = {
      user: req.user.uid,
      type: "verification",
      title: verificationStatus === "verified" ? "Profile verified" : "Verification submitted",
      body:
        verificationStatus === "verified"
          ? "Your student profile has been verified."
          : "Your verification request has been submitted for review.",
      link: "/profile",
      metadata: {
        verificationStatus,
        verificationMethod: verificationMethod || "college-email",
      },
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    const notifRef = await db.collection("notifications").add(notifData);
    const io = req.app.get("io");
    if (io) {
      const notifSnap = await notifRef.get();
      io.to(req.user.uid).emit("notification", docToObj(notifSnap));
    }

    const updatedDoc = await userRef.get();
    res.json({
      user: sanitizeUser(docToObj(updatedDoc)),
      message:
        verificationStatus === "verified"
          ? "Student account verified successfully"
          : "Verification request submitted",
    });
  } catch (error) {
    next(error);
  }
};

export const uploadImage = async (req, res, next) => {
  try {
    const { type, imageUrl } = req.body;
    if (!type || !["profile", "cover"].includes(type)) {
      res.status(400);
      throw new Error("Invalid image type. Must be 'profile' or 'cover'");
    }
    if (!imageUrl || typeof imageUrl !== "string" || !isSafeMediaUrl(imageUrl)) {
      res.status(400);
      throw new Error("A valid http(s) or image data URL is required");
    }

    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      res.status(404);
      throw new Error("User not found");
    }

    const cleanUrl = imageUrl.trim();
    const user = docToObj(userDoc);
    const updates = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (type === "profile") {
      user.profileImage = cleanUrl;
      updates.profileImage = cleanUrl;
      updates.photoURL = cleanUrl;
      updates["profile.profileImage"] = cleanUrl;
    } else {
      user.coverImage = cleanUrl;
      updates.coverImage = cleanUrl;
    }

    checkProfileCompletion(user);
    updates.profileCompleted = user.profileCompleted;

    await userRef.update(updates);
    const updatedDoc = await userRef.get();
    const updatedUser = sanitizeUser(docToObj(updatedDoc));
    const completionPercentage = calculateCompletion(updatedUser);

    res.json({
      user: updatedUser,
      completionPercentage,
      message: `${type === "profile" ? "Profile" : "Cover"} image updated successfully`,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAccount = async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const db = getFirestoreDb();
    await db.collection("users").doc(uid).delete();

    try {
      await getAdminAuth().deleteUser(uid);
    } catch (authErr) {
      logger.warn(`Could not delete Firebase Auth user ${uid}: ${authErr.message}`);
    }

    logger.info(`User account deleted: ${uid}`);
    res.json({ message: "Account deleted successfully" });
  } catch (error) {
    next(error);
  }
};
