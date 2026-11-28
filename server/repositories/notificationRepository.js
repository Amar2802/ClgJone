import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
    }
  );
};

export const normalizeNotification = (data = {}, docId = null) => {
  if (!data) return null;
  const id = docId || data.id || data._id;
  const createdAt = data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date();

  return {
    _id: id,
    id,
    user: data.userId || data.user,
    userId: data.userId || data.user,
    type: data.type || "system",
    message: data.message || "",
    title: data.title || "",
    relatedId: data.relatedId || null,
    isRead: Boolean(data.isRead),
    createdAt,
  };
};

class NotificationRepository {
  get collection() {
    return firestoreDb.collection("notifications");
  }

  async findByUser(userId, limit = 50) {
    const uid = userId.toString();
    const snap = await this.collection
      .where("userId", "==", uid)
      .limit(limit)
      .get();

    const list = [];
    snap.forEach((doc) => {
      list.push(normalizeNotification(doc.data(), doc.id));
    });

    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  async countUnread(userId) {
    const uid = userId.toString();
    const snap = await this.collection
      .where("userId", "==", uid)
      .where("isRead", "==", false)
      .get();

    return snap.size;
  }

  async markRead(notificationId, userId) {
    const docRef = this.collection.doc(notificationId.toString());
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;

    const data = docSnap.data();
    if (data.userId && data.userId !== userId.toString()) {
      return null;
    }

    await docRef.set({ isRead: true }, { merge: true });
    return normalizeNotification({ ...data, isRead: true }, notificationId);
  }

  async markAllRead(userId) {
    const uid = userId.toString();
    const snap = await this.collection
      .where("userId", "==", uid)
      .where("isRead", "==", false)
      .get();

    if (snap.empty) return;

    const batch = firestoreDb.batch();
    snap.forEach((doc) => {
      batch.set(doc.ref, { isRead: true }, { merge: true });
    });
    await batch.commit();
  }

  async create(data) {
    const uid = (data.userId || data.user).toString();
    const newDoc = {
      userId: uid,
      user: uid,
      type: data.type || "system",
      title: data.title || "",
      message: data.message || "",
      relatedId: data.relatedId ? data.relatedId.toString() : null,
      isRead: false,
      createdAt: getFieldValue().serverTimestamp(),
    };

    const docRef = await this.collection.add(newDoc);
    return normalizeNotification(newDoc, docRef.id);
  }
}

export const notificationRepository = new NotificationRepository();
export default notificationRepository;
