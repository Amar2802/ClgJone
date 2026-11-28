import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
      increment: (n) => n,
    }
  );
};

export const normalizeUser = (data = {}, docId = null) => {
  if (!data) return null;
  const uid = docId || data.uid || data.id || data._id?.toString();

  // Normalize nested profile & preferences for full backward compatibility
  const college = data.college || data.profile?.college || "";
  const branch = data.branch || data.profile?.branch || data.profile?.course || "";
  const year = data.year || data.profile?.year || "";
  const gender = data.gender || data.profile?.gender || "prefer_not_to_say";
  const bio = data.bio || data.profile?.bio || "";
  const profileImage = data.profileImage || data.avatarUrl || data.profile?.profileImage || "";
  const coverImage = data.coverImage || data.bannerUrl || "";

  return {
    _id: uid,
    id: uid,
    uid,
    name: data.name || "",
    email: (data.email || "").toLowerCase(),
    phone: data.phone || "",
    gender,
    bio,
    profileImage,
    avatarUrl: profileImage,
    coverImage,
    bannerUrl: coverImage,
    city: data.city || "",
    area: data.area || "",
    state: data.state || "",
    college,
    branch,
    year,
    userType: data.userType || "Student",
    interests: Array.isArray(data.interests) ? data.interests : (data.interestTags || []),
    hobbies: Array.isArray(data.hobbies) ? data.hobbies : [],
    languages: Array.isArray(data.languages) ? data.languages : [],
    verificationStatus: data.verificationStatus || "not_verified",
    collegeIdImageUrl: data.collegeIdImageUrl || "",
    isLookingForRoommate: Boolean(data.isLookingForRoommate),
    accommodationIntent: Array.isArray(data.accommodationIntent)
      ? data.accommodationIntent
      : (data.isLookingForRoommate ? ["roommate"] : []),
    budgetMin: Number(data.budgetMin || 0),
    budgetMax: Number(data.budgetMax || 0),
    interestTags: Array.isArray(data.interestTags) ? data.interestTags : (data.interests || []),
    sleepSchedule: data.sleepSchedule || data.preferences?.sleepSchedule || "flexible",
    cleanlinessLevel: Number(data.cleanlinessLevel || data.preferences?.cleanlinessLevel || 3),
    smoking: data.smoking || data.preferences?.smokingPreference || "no",
    drinking: data.drinking || data.preferences?.drinkingPreference || "no",
    livesAlone: Boolean(data.livesAlone),
    preferredGender: data.preferredGender || data.preferences?.preferredRoommateGender || "any",
    profileCompleted: Boolean(data.profileCompleted),
    savedProfiles: Array.isArray(data.savedProfiles) ? data.savedProfiles : [],
    socialLinks: data.socialLinks || {},
    privacySettings: data.privacySettings || {},
    isActive: data.isActive !== false,
    profile: {
      college,
      course: branch,
      branch,
      year,
      gender,
      bio,
      profileImage,
      ...(data.profile || {}),
    },
    preferences: {
      budgetRange: data.budgetMax ? `₹${data.budgetMin} - ₹${data.budgetMax}` : (data.preferences?.budgetRange || ""),
      preferredLocation: data.area || data.city || data.preferences?.preferredLocation || "",
      cleanlinessLevel: data.cleanlinessLevel || data.preferences?.cleanlinessLevel || 3,
      sleepSchedule: data.sleepSchedule || data.preferences?.sleepSchedule || "flexible",
      smokingPreference: data.smoking || data.preferences?.smokingPreference || "no",
      drinkingPreference: data.drinking || data.preferences?.drinkingPreference || "no",
      preferredRoommateGender: data.preferredGender || data.preferences?.preferredRoommateGender || "any",
      ...(data.preferences || {}),
    },
    createdAt: data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date(),
    updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt)) : new Date(),
  };
};

class UserRepository {
  get collection() {
    return firestoreDb.collection("users");
  }

  get roommateCollection() {
    return firestoreDb.collection("roommate_profiles");
  }

  async findById(uidOrId) {
    if (!uidOrId) return null;
    const strId = uidOrId.toString();

    // 1. Direct document key lookup
    const docSnap = await this.collection.doc(strId).get();
    if (docSnap.exists) {
      return normalizeUser(docSnap.data(), docSnap.id);
    }

    // 2. Fallback query for legacy mongo IDs or google IDs
    const querySnap = await this.collection.where("legacyMongoId", "==", strId).limit(1).get();
    if (!querySnap.empty) {
      const doc = querySnap.docs[0];
      return normalizeUser(doc.data(), doc.id);
    }

    const googleSnap = await this.collection.where("googleId", "==", strId).limit(1).get();
    if (!googleSnap.empty) {
      const doc = googleSnap.docs[0];
      return normalizeUser(doc.data(), doc.id);
    }

    return null;
  }

  async findByEmail(email) {
    if (!email) return null;
    const normalized = email.toLowerCase().trim();
    const snap = await this.collection.where("email", "==", normalized).limit(1).get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    return normalizeUser(doc.data(), doc.id);
  }

  async create(userData) {
    const uid = userData.uid || userData.firebaseUid || userData.googleId || userData._id?.toString() || `usr_${Date.now()}`;
    const normalized = normalizeUser({ ...userData, uid }, uid);

    const dataToSave = {
      ...normalized,
      uid,
      createdAt: getFieldValue().serverTimestamp(),
      updatedAt: getFieldValue().serverTimestamp(),
    };

    await this.collection.doc(uid).set(dataToSave, { merge: true });

    if (normalized.isLookingForRoommate) {
      await this.syncRoommateProfile(normalized);
    }

    return normalizeUser(dataToSave, uid);
  }

  async update(uid, updates = {}) {
    if (!uid) throw new Error("UID is required to update user");
    const strUid = uid.toString();

    const dataToUpdate = {
      ...updates,
      updatedAt: getFieldValue().serverTimestamp(),
    };

    await this.collection.doc(strUid).set(dataToUpdate, { merge: true });
    const fresh = await this.findById(strUid);

    if (fresh && (updates.isLookingForRoommate !== undefined || updates.preferences || updates.cleanlinessLevel)) {
      await this.syncRoommateProfile(fresh);
    }

    return fresh;
  }

  async syncRoommateProfile(user) {
    if (!user || !user.uid) return;
    try {
      const roommateData = {
        userId: user.uid,
        userName: user.name || "",
        userCollege: user.college || user.profile?.college || "",
        userAvatarUrl: user.avatarUrl || user.profileImage || "",
        userGender: user.gender || "prefer_not_to_say",
        userVerificationStatus: user.verificationStatus || "not_verified",
        city: user.city || "",
        area: user.area || "",
        budgetMin: Number(user.budgetMin || 0),
        budgetMax: Number(user.budgetMax || 0),
        interestTags: user.interestTags || user.interests || [],
        sleepSchedule: user.sleepSchedule || "flexible",
        cleanlinessLevel: Number(user.cleanlinessLevel || 3),
        smoking: user.smoking || "no",
        drinking: user.drinking || "no",
        livesAlone: Boolean(user.livesAlone),
        lookingForRoommate: Boolean(user.isLookingForRoommate),
        preferredGender: user.preferredGender || "any",
        bio: user.bio || "",
        updatedAt: getFieldValue().serverTimestamp(),
      };
      await this.roommateCollection.doc(user.uid).set(roommateData, { merge: true });
    } catch (err) {
      logger.warn(`Failed to sync roommate profile for ${user.uid}: ${err.message}`);
    }
  }

  async findAll(options = {}) {
    const { excludeUid, limit = 100 } = options;
    let query = this.collection.where("isActive", "==", true).limit(limit);
    const snap = await query.get();

    const results = [];
    snap.forEach((doc) => {
      if (!excludeUid || doc.id !== excludeUid.toString()) {
        results.push(normalizeUser(doc.data(), doc.id));
      }
    });
    return results;
  }

  async search(searchTerm, excludeUid) {
    if (!searchTerm) return [];
    const term = searchTerm.toLowerCase().trim();
    const all = await this.findAll({ excludeUid, limit: 200 });

    return all.filter((u) => {
      const name = (u.name || "").toLowerCase();
      const college = (u.college || u.profile?.college || "").toLowerCase();
      const branch = (u.branch || u.profile?.branch || u.profile?.course || "").toLowerCase();
      const city = (u.city || "").toLowerCase();
      return (
        name.includes(term) ||
        college.includes(term) ||
        branch.includes(term) ||
        city.includes(term)
      );
    });
  }

  async count(filter = {}) {
    try {
      let query = this.collection;
      if (filter.verificationStatus) {
        query = query.where("verificationStatus", "==", filter.verificationStatus);
      }
      if (filter.isLookingForRoommate !== undefined) {
        query = query.where("isLookingForRoommate", "==", filter.isLookingForRoommate);
      }
      if (typeof query.count === "function") {
        const countSnap = await query.count().get();
        return countSnap.data().count;
      }
      const snap = await query.get();
      return snap.size;
    } catch (err) {
      logger.warn(`User count query fallback: ${err.message}`);
      return 0;
    }
  }

  async distinctColleges() {
    try {
      const snap = await this.collection.get();
      const set = new Set();
      snap.forEach((doc) => {
        const data = doc.data();
        const college = (data.college || data.profile?.college || "").trim();
        if (college) set.add(college);
      });
      return Array.from(set);
    } catch (err) {
      logger.warn(`Distinct colleges fallback: ${err.message}`);
      return [];
    }
  }

  async delete(uid) {
    if (!uid) return;
    await this.collection.doc(uid.toString()).delete();
    await this.roommateCollection.doc(uid.toString()).delete().catch(() => {});
  }
}

export const userRepository = new UserRepository();
export default userRepository;
