import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj } from "../utils/firestoreHelpers.js";

export const getNotifications = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection("notifications")
      .where("user", "==", req.user.uid)
      .get();

    const all = snap.docs.map(docToObj);
    all.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    const notifications = all.slice(0, 50);
    const unreadCount = all.filter((n) => !n.isRead).length;

    res.json({ notifications, unreadCount });
  } catch (error) {
    next(error);
  }
};

export const markNotificationRead = async (req, res, next) => {
  try {
    const notificationId = req.params.id || req.params.notificationId;
    if (!notificationId || !notificationId.trim()) {
      res.status(400);
      throw new Error("Invalid notification ID");
    }

    const db = getFirestoreDb();
    const notifRef = db.collection("notifications").doc(notificationId);
    const doc = await notifRef.get();

    if (!doc.exists || doc.data()?.user !== req.user.uid) {
      res.status(404);
      throw new Error("Notification not found");
    }

    await notifRef.update({
      isRead: true,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updated = await notifRef.get();
    res.json(docToObj(updated));
  } catch (error) {
    next(error);
  }
};

export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection("notifications")
      .where("user", "==", req.user.uid)
      .where("isRead", "==", false)
      .get();

    if (!snap.empty) {
      const batch = db.batch();
      snap.docs.forEach((doc) => {
        batch.update(doc.ref, {
          isRead: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      await batch.commit();
    }

    res.json({ message: "Notifications marked as read" });
  } catch (error) {
    next(error);
  }
};
