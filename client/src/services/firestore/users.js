import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

/**
 * Normalizes a Firestore user document into the shape expected by both
 * mobile apps and existing React components.
 */
export const mapFirestoreUserToAppUser = (data, uid) => {
  if (!data) return null;
  const resolvedUid = uid || data.uid || data.id || data._id;

  return {
    _id: resolvedUid,
    id: resolvedUid,
    uid: resolvedUid,
    name: data.name || "",
    email: data.email || "",
    bio: data.bio || "",
    avatarUrl: data.avatarUrl || data.profileImage || "",
    profileImage: data.avatarUrl || data.profileImage || "",
    bannerUrl: data.bannerUrl || data.coverImage || "",
    coverImage: data.bannerUrl || data.coverImage || "",

    // Academic & Demographics
    college: data.college || data.profile?.college || "",
    branch: data.branch || data.profile?.branch || "",
    year: data.year || data.profile?.year || "",
    gender: data.gender || data.profile?.gender || "prefer_not_to_say",
    verificationStatus: data.verificationStatus || "not_verified",
    collegeIdImageUrl: data.collegeIdImageUrl || "",

    // Roommate Living Preferences
    isLookingForRoommate: Boolean(data.isLookingForRoommate),
    accommodationIntent: data.isLookingForRoommate ? ["roommate"] : (data.accommodationIntent || []),
    city: data.city || "",
    area: data.area || "",
    budgetMin: Number(data.budgetMin || 0),
    budgetMax: Number(data.budgetMax || 0),
    interestTags: Array.isArray(data.interestTags) ? data.interestTags : (data.interests || []),
    interests: Array.isArray(data.interestTags) ? data.interestTags : (data.interests || []),
    sleepSchedule: data.sleepSchedule || "flexible",
    cleanlinessLevel: Number(data.cleanlinessLevel || 3),
    smoking: data.smoking || "no",
    drinking: data.drinking || "no",
    livesAlone: Boolean(data.livesAlone),
    preferredGender: data.preferredGender || "any",

    // Status
    profileCompleted: Boolean(data.profileCompleted),
    isActive: data.isActive !== false,

    // Nested compatibility structures for existing React UI
    profile: {
      college: data.college || data.profile?.college || "",
      branch: data.branch || data.profile?.branch || "",
      year: data.year || data.profile?.year || "",
      gender: data.gender || data.profile?.gender || "",
      bio: data.bio || data.profile?.bio || "",
      profileImage: data.avatarUrl || data.profileImage || "",
    },
    preferences: {
      budgetRange: data.budgetMax ? `₹${data.budgetMin} - ₹${data.budgetMax}` : (data.preferences?.budgetRange || ""),
      preferredLocation: data.area || data.city || data.preferences?.preferredLocation || "",
      preferredRoommateGender: data.preferredGender || "any",
      cleanlinessLevel: data.cleanlinessLevel?.toString() || data.preferences?.cleanlinessLevel || "3",
      sleepSchedule: data.sleepSchedule || data.preferences?.sleepSchedule || "flexible",
      smokingPreference: data.smoking || data.preferences?.smokingPreference || "no",
      drinkingPreference: data.drinking || data.preferences?.drinkingPreference || "no",
      interests: Array.isArray(data.interestTags) ? data.interestTags : (data.preferences?.interests || []),
    },

    // Timestamps
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : (data.createdAt || new Date()),
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : (data.updatedAt || new Date()),
    lastLoginAt: data.lastLoginAt?.toDate ? data.lastLoginAt.toDate() : (data.lastLoginAt || new Date()),
  };
};

/**
 * Transforms web application user updates into canonical Firestore document fields.
 */
export const mapAppUserToFirestore = (updates = {}) => {
  const firestoreData = {};

  if (updates.name !== undefined) firestoreData.name = updates.name;
  if (updates.email !== undefined) firestoreData.email = updates.email;
  if (updates.bio !== undefined) firestoreData.bio = updates.bio;
  if (updates.avatarUrl !== undefined) firestoreData.avatarUrl = updates.avatarUrl;
  if (updates.profileImage !== undefined) firestoreData.avatarUrl = updates.profileImage;
  if (updates.bannerUrl !== undefined) firestoreData.bannerUrl = updates.bannerUrl;
  if (updates.coverImage !== undefined) firestoreData.bannerUrl = updates.coverImage;

  // Academic
  if (updates.college !== undefined) firestoreData.college = updates.college;
  if (updates.profile?.college !== undefined) firestoreData.college = updates.profile.college;
  if (updates.branch !== undefined) firestoreData.branch = updates.branch;
  if (updates.profile?.branch !== undefined) firestoreData.branch = updates.profile.branch;
  if (updates.year !== undefined) firestoreData.year = updates.year;
  if (updates.profile?.year !== undefined) firestoreData.year = updates.profile.year;
  if (updates.gender !== undefined) firestoreData.gender = updates.gender;
  if (updates.profile?.gender !== undefined) firestoreData.gender = updates.profile.gender;

  // Roommate intent & habits
  if (updates.isLookingForRoommate !== undefined) {
    firestoreData.isLookingForRoommate = Boolean(updates.isLookingForRoommate);
  } else if (updates.accommodationIntent !== undefined) {
    firestoreData.isLookingForRoommate = Array.isArray(updates.accommodationIntent)
      ? updates.accommodationIntent.includes("roommate")
      : false;
  }

  if (updates.city !== undefined) firestoreData.city = updates.city;
  if (updates.area !== undefined) firestoreData.area = updates.area;
  if (updates.budgetMin !== undefined) firestoreData.budgetMin = Number(updates.budgetMin);
  if (updates.budgetMax !== undefined) firestoreData.budgetMax = Number(updates.budgetMax);

  if (updates.interestTags !== undefined) {
    firestoreData.interestTags = updates.interestTags;
  } else if (updates.interests !== undefined) {
    firestoreData.interestTags = updates.interests;
  }

  if (updates.sleepSchedule !== undefined) firestoreData.sleepSchedule = updates.sleepSchedule;
  if (updates.preferences?.sleepSchedule !== undefined) firestoreData.sleepSchedule = updates.preferences.sleepSchedule;

  if (updates.cleanlinessLevel !== undefined) firestoreData.cleanlinessLevel = Number(updates.cleanlinessLevel);
  if (updates.preferences?.cleanlinessLevel !== undefined) firestoreData.cleanlinessLevel = Number(updates.preferences.cleanlinessLevel);

  if (updates.smoking !== undefined) firestoreData.smoking = updates.smoking;
  if (updates.preferences?.smokingPreference !== undefined) firestoreData.smoking = updates.preferences.smokingPreference;

  if (updates.drinking !== undefined) firestoreData.drinking = updates.drinking;
  if (updates.preferences?.drinkingPreference !== undefined) firestoreData.drinking = updates.preferences.drinkingPreference;

  if (updates.preferredGender !== undefined) firestoreData.preferredGender = updates.preferredGender;
  if (updates.preferences?.preferredRoommateGender !== undefined) firestoreData.preferredGender = updates.preferences.preferredRoommateGender;

  if (updates.profileCompleted !== undefined) firestoreData.profileCompleted = Boolean(updates.profileCompleted);
  if (updates.isActive !== undefined) firestoreData.isActive = updates.isActive;

  firestoreData.updatedAt = serverTimestamp();
  return firestoreData;
};

/**
 * Fetch a single user profile from Firestore users collection.
 */
export const getUserDocument = async (uid) => {
  if (!uid) return null;
  const userRef = doc(db, "users", uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) return null;
  return mapFirestoreUserToAppUser(snap.data(), snap.id);
};

/**
 * Subscribe to real-time updates for a user document.
 */
export const subscribeToUser = (uid, onUpdate, onError) => {
  if (!uid) return () => {};
  const userRef = doc(db, "users", uid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(mapFirestoreUserToAppUser(snap.data(), snap.id));
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.warn(`[Firestore users] subscription error for uid ${uid}:`, err);
      if (onError) onError(err);
    }
  );
};

/**
 * Upsert user profile document in Firestore.
 */
export const setUserDocument = async (uid, userData, merge = true) => {
  if (!uid) throw new Error("User UID required for setUserDocument");
  const userRef = doc(db, "users", uid);
  const mapped = mapAppUserToFirestore(userData);
  await setDoc(userRef, { uid, ...mapped }, { merge });
  return getUserDocument(uid);
};

/**
 * Update selected user profile attributes in Firestore.
 */
export const updateUserDocument = async (uid, partialData) => {
  if (!uid) throw new Error("User UID required for updateUserDocument");
  const userRef = doc(db, "users", uid);
  const mapped = mapAppUserToFirestore(partialData);
  await updateDoc(userRef, mapped);
  return getUserDocument(uid);
};
