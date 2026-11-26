import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, sanitizeUser } from "../utils/firestoreHelpers.js";
import { calculateCompletion } from "./profileController.js";
import logger from "../utils/logger.js";

const buildDefaultUserDoc = ({ uid, email, name, photoURL, phone }) => ({
  uid,
  name: (name || "").trim() || (email ? email.split("@")[0] : "Student"),
  email: (email || "").toLowerCase().trim(),
  photoURL: photoURL || "",
  profileImage: photoURL || "",
  coverImage: "",
  phone: (phone || "").trim(),
  collegeEmail: "",
  collegeIdNumber: "",
  age: null,
  gender: "",
  city: "",
  state: "",
  bio: "",
  interests: [],
  hobbies: [],
  languages: [],
  userType: "Student",
  accommodationIntent: [],
  verificationStatus: "unverified",
  verificationMethod: "",
  verificationDocuments: [],
  verificationNotes: "",
  accountStatus: "active",
  profileCompleted: false,
  profile: {
    college: "",
    course: "",
    year: "",
    branch: "",
    gender: "",
    bio: "",
    profileImage: photoURL || "",
    targetCity: "",
    flatType: "",
    coachingOrCompany: "",
    sleep_schedule: "",
    cleanliness: "",
    study_habits: "",
    smoking_drinking: "",
  },
  preferences: {
    budgetRange: "",
    preferredLocation: "",
    preferredRoomType: "",
    preferredRoommateGender: "",
    foodPreference: "",
    moveInDate: "",
    smokingPreference: "",
    drinkingPreference: "",
    cleanlinessLevel: "",
    sleepSchedule: "",
    studyHabits: "",
    studyPreference: "",
    guestPolicy: "",
    petsPreference: "",
    interests: [],
  },
  socialLinks: {
    linkedin: "",
    instagram: "",
    portfolio: "",
  },
  privacySettings: {
    showPhone: false,
    showEmail: false,
    showSocials: false,
    publicProfileVisibility: true,
  },
  savedProfiles: [],
});

export const syncSession = async (req, res, next) => {
  try {
    const { uid, email, name: tokenName, picture: tokenPicture } = req.auth;
    const { name: bodyName, photoURL: bodyPhoto, phone: bodyPhone } = req.body || {};

    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(uid);
    const snap = await userRef.get();

    if (!snap.exists) {
      const now = FieldValue.serverTimestamp();
      const newDoc = {
        ...buildDefaultUserDoc({
          uid,
          email,
          name: bodyName || tokenName,
          photoURL: bodyPhoto || tokenPicture,
          phone: bodyPhone,
        }),
        createdAt: now,
        updatedAt: now,
      };
      await userRef.set(newDoc);
      const createdSnap = await userRef.get();
      const userObj = sanitizeUser(docToObj(createdSnap));
      userObj.completionPercentage = calculateCompletion(userObj);
      logger.info(`Created Firestore profile for Firebase UID: ${uid}`);
      return res.status(201).json({ success: true, ...userObj });
    }

    const existing = docToObj(snap);
    const updates = {};
    const resolvedPhoto = bodyPhoto || tokenPicture || "";
    const resolvedName = (bodyName || tokenName || "").trim();

    if (resolvedPhoto && !existing.photoURL && !existing.profileImage) {
      updates.photoURL = resolvedPhoto;
      updates.profileImage = resolvedPhoto;
    }
    if (resolvedName && !existing.name) {
      updates.name = resolvedName;
    }
    if (email && !existing.email) {
      updates.email = email.toLowerCase().trim();
    }

    if (Object.keys(updates).length > 0) {
      updates.updatedAt = FieldValue.serverTimestamp();
      await userRef.update(updates);
      const refreshedSnap = await userRef.get();
      const userObj = sanitizeUser(docToObj(refreshedSnap));
      userObj.completionPercentage = calculateCompletion(userObj);
      return res.json({ success: true, ...userObj });
    }

    const userObj = sanitizeUser(existing);
    userObj.completionPercentage = calculateCompletion(userObj);
    return res.json({ success: true, ...userObj });
  } catch (error) {
    next(error);
  }
};

export const logout = async (req, res) => {
  res.json({ message: "Logged out successfully" });
};

export const getAuthMe = async (req, res) => {
  const userObj = sanitizeUser(req.user);
  userObj.completionPercentage = calculateCompletion(userObj);
  res.json(userObj);
};
