import {
  collection,
  doc,
  getDocs,
  updateDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

/**
 * Subscribe to real-time in-app notifications for the user
 */
export const subscribeToNotifications = (uid, onUpdate, onError, maxItems = 20) => {
  if (!uid) return () => {};

  const colRef = collection(db, "users", uid, "notifications");
  const q = query(colRef, orderBy("createdAt", "desc"), limit(maxItems));

  return onSnapshot(
    q,
    (snap) => {
      const notifications = snap.docs.map((d) => {
        const data = d.data();
        const createdAt = data.createdAt?.toDate
          ? data.createdAt.toDate()
          : (data.createdAt || new Date());
        return {
          id: d.id,
          _id: d.id,
          title: data.title || "",
          body: data.body || "",
          message: data.body || "",
          type: data.type || "general",
          isRead: Boolean(data.read || data.isRead),
          read: Boolean(data.read || data.isRead),
          createdAt: createdAt.toISOString ? createdAt.toISOString() : new Date().toISOString(),
          data: data.data || {},
        };
      });

      const unreadCount = notifications.filter((n) => !n.isRead).length;
      onUpdate({ notifications, unreadCount });
    },
    (err) => {
      console.warn(`[Firestore notifications] subscribe error for ${uid}:`, err);
      if (onError) onError(err);
    }
  );
};

/**
 * Mark a notification as read
 */
export const markNotificationAsRead = async (uid, notificationId) => {
  if (!uid || !notificationId) return;
  const notifRef = doc(db, "users", uid, "notifications", notificationId);
  await updateDoc(notifRef, {
    read: true,
    isRead: true,
    readAt: serverTimestamp(),
  });
};
