import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

export const mapRoommateProfileToApp = (data, id) => {
  if (!data) return null;
  const userId = data.userId || id;
  return {
    _id: userId,
    id: userId,
    userId,
    name: data.userName || "Unknown",
    college: data.userCollege || "",
    avatarUrl: data.userAvatarUrl || "",
    profileImage: data.userAvatarUrl || "",
    gender: data.userGender || "any",
    verificationStatus: data.userVerificationStatus || "not_verified",
    bio: data.bio || "",
    city: data.city || "",
    area: data.area || "",
    budgetMin: Number(data.budgetMin || 0),
    budgetMax: Number(data.budgetMax || 0),
    interestTags: Array.isArray(data.interestTags) ? data.interestTags : [],
    interests: Array.isArray(data.interestTags) ? data.interestTags : [],
    sleepSchedule: data.sleepSchedule || "flexible",
    cleanlinessLevel: Number(data.cleanlinessLevel || 3),
    smoking: data.smoking || "no",
    drinking: data.drinking || "no",
    livesAlone: Boolean(data.livesAlone),
    lookingForRoommate: data.lookingForRoommate !== false,
    preferredGender: data.preferredGender || "any",
    profile: {
      college: data.userCollege || "",
      gender: data.userGender || "",
      bio: data.bio || "",
      profileImage: data.userAvatarUrl || "",
    },
    preferences: {
      budgetRange: data.budgetMax ? `₹${data.budgetMin} - ₹${data.budgetMax}` : "",
      preferredLocation: data.area || data.city || "",
      preferredRoommateGender: data.preferredGender || "any",
      cleanlinessLevel: data.cleanlinessLevel?.toString() || "3",
      sleepSchedule: data.sleepSchedule || "flexible",
      smokingPreference: data.smoking || "no",
      drinkingPreference: data.drinking || "no",
      interests: Array.isArray(data.interestTags) ? data.interestTags : [],
    },
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : (data.createdAt || new Date()),
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : (data.updatedAt || new Date()),
  };
};

/**
 * Fetch all roommate profiles from Firestore
 */
export const getRoommateProfiles = async (filters = {}) => {
  try {
    const colRef = collection(db, "roommate_profiles");
    let q = query(colRef, where("lookingForRoommate", "==", true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapRoommateProfileToApp(d.data(), d.id));
  } catch (err) {
    console.warn("[Firestore roommates] getRoommateProfiles query failed, falling back to full scan:", err);
    const snap = await getDocs(collection(db, "roommate_profiles"));
    return snap.docs
      .map((d) => mapRoommateProfileToApp(d.data(), d.id))
      .filter((p) => p.lookingForRoommate);
  }
};

/**
 * Real-time subscription to active roommate profiles
 */
export const subscribeToRoommates = (onUpdate, onError) => {
  const colRef = collection(db, "roommate_profiles");
  const q = query(colRef, where("lookingForRoommate", "==", true));

  return onSnapshot(
    q,
    (snap) => {
      const profiles = snap.docs.map((d) => mapRoommateProfileToApp(d.data(), d.id));
      onUpdate(profiles);
    },
    (err) => {
      console.warn("[Firestore roommates] onSnapshot error:", err);
      // Fallback subscription without filter if composite index is pending
      const unsubFallback = onSnapshot(
        colRef,
        (fallbackSnap) => {
          const profiles = fallbackSnap.docs
            .map((d) => mapRoommateProfileToApp(d.data(), d.id))
            .filter((p) => p.lookingForRoommate);
          onUpdate(profiles);
        },
        onError
      );
      return unsubFallback;
    }
  );
};

/**
 * Save or update current user's roommate profile
 */
export const syncRoommateProfile = async (user) => {
  if (!user?.uid && !user?._id) return;
  const uid = user.uid || user._id;
  const profileRef = doc(db, "roommate_profiles", uid);

  const payload = {
    userId: uid,
    bio: user.bio || user.profile?.bio || "",
    city: user.city || "",
    area: user.area || "",
    budgetMin: Number(user.budgetMin || 0),
    budgetMax: Number(user.budgetMax || 0),
    interestTags: Array.isArray(user.interestTags)
      ? user.interestTags
      : (Array.isArray(user.interests) ? user.interests : []),
    sleepSchedule: user.sleepSchedule || user.preferences?.sleepSchedule || "flexible",
    cleanlinessLevel: Number(user.cleanlinessLevel || user.preferences?.cleanlinessLevel || 3),
    smoking: user.smoking || user.preferences?.smokingPreference || "no",
    drinking: user.drinking || user.preferences?.drinkingPreference || "no",
    livesAlone: Boolean(user.livesAlone),
    lookingForRoommate: user.isLookingForRoommate !== false,
    preferredGender: user.preferredGender || user.preferences?.preferredRoommateGender || "any",
    userName: user.name || "Student",
    userCollege: user.college || user.profile?.college || "",
    userAvatarUrl: user.avatarUrl || user.profileImage || "",
    userVerificationStatus: user.verificationStatus || "not_verified",
    userGender: user.gender || user.profile?.gender || "any",
    updatedAt: serverTimestamp(),
  };

  await setDoc(profileRef, payload, { merge: true });
};

/**
 * Delete or disable roommate profile
 */
export const deleteRoommateProfile = async (uid) => {
  if (!uid) return;
  const profileRef = doc(db, "roommate_profiles", uid);
  await deleteDoc(profileRef);
};
