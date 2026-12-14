import { getFirestoreDb } from "../config/firebaseAdmin.js";

const toIso = (val) => {
  if (!val) return val;
  if (typeof val.toDate === "function") {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  return val;
};

export const normalizeTimestamps = (obj) => {
  if (!obj || typeof obj !== "object") return obj;
  const out = { ...obj };
  if (out.createdAt) out.createdAt = toIso(out.createdAt);
  if (out.updatedAt) out.updatedAt = toIso(out.updatedAt);
  if (out.date) out.date = toIso(out.date);
  return out;
};

export const docToObj = (doc) => {
  if (!doc || !doc.exists) return null;
  const data = normalizeTimestamps(doc.data());
  return {
    ...data,
    id: doc.id,
    _id: doc.id,
  };
};

export const sanitizeUser = (user) => {
  if (!user) return null;
  const {
    password,
    resetPasswordCode,
    resetPasswordExpires,
    ...safe
  } = user;
  const uid = safe.uid || safe._id || safe.id;
  return {
    ...safe,
    uid,
    id: uid,
    _id: uid,
  };
};

export const isSafeMediaUrl = (value) => {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return true;
  return false;
};

export const sanitizePublicUser = (user) => {
  const base = sanitizeUser(user);
  if (!base) return null;
  const {
    collegeEmail,
    collegeIdNumber,
    verificationDocuments,
    verificationNotes,
    savedProfiles,
    blockedUsers,
    ...rest
  } = base;
  const privacy = rest.privacySettings || {};
  return {
    ...rest,
    email: privacy.showEmail ? rest.email || "" : "",
    phone: privacy.showPhone ? rest.phone || "" : "",
    socialLinks: privacy.showSocials ? rest.socialLinks || {} : {},
  };
};

export const pickPublicUserSummary = (user) => {
  if (!user) return null;
  const uid = user.uid || user._id || user.id;
  return {
    uid,
    _id: uid,
    id: uid,
    name: user.name || "",
    email: user.privacySettings?.showEmail ? user.email || "" : "",
    profileImage: user.profileImage || user.photoURL || "",
    photoURL: user.photoURL || user.profileImage || "",
    profile: user.profile || {},
    preferences: user.preferences || {},
    verificationStatus: user.verificationStatus || "unverified",
  };
};

export const batchGetUsersMap = async (uids = [], dbOverride = null) => {
  const uniqueIds = Array.from(
    new Set(uids.filter((id) => typeof id === "string" && id.trim().length > 0))
  );
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  const db = dbOverride || getFirestoreDb();
  const refs = uniqueIds.map((uid) => db.collection("users").doc(uid));
  const docs = await db.getAll(...refs);
  docs.forEach((doc) => {
    if (doc.exists) {
      map.set(doc.id, sanitizeUser(docToObj(doc)));
    }
  });
  return map;
};

export const buildPersonalChatId = (uidA, uidB) => {
  const [first, second] = [String(uidA), String(uidB)].sort();
  return `${first}_${second}`;
};
