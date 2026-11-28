import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  where,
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
 * Mark a notification as read.
 * Firestore rules only allow changing `read` and `readAt` (same as the mobile app).
 */
export const markNotificationAsRead = async (uid, notificationId) => {
  if (!uid || !notificationId) return;
  const notifRef = doc(db, "users", uid, "notifications", notificationId);
  await updateDoc(notifRef, {
    read: true,
    readAt: serverTimestamp(),
  });
};

// ---------------------------------------------------------------------------
// Notifications list for the website, built from the SAME data the phone app
// uses, so a request or message from either app shows up on both:
//   1. users/{uid}/notifications        (stored notifications, if any)
//   2. connection_requests to me        ("X wants to connect")
//   3. my requests that were accepted   ("X accepted your request")
//   4. personal_message_notifications   ("New message from X")
// Items 2-4 are derived, so their "read" state is remembered in this browser.

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : new Date(0));
const readKey = (uid) => `clgjone:readNotifications:${uid}`;
const getLocalRead = (uid) => {
  try {
    return new Set(JSON.parse(localStorage.getItem(readKey(uid)) || "[]"));
  } catch {
    return new Set();
  }
};
const saveLocalRead = (uid, set) => {
  try {
    localStorage.setItem(readKey(uid), JSON.stringify(Array.from(set).slice(-500)));
  } catch {
    // storage unavailable (private mode) - read state just won't persist
  }
};

const userNameCache = new Map();
const getUserName = async (uid) => {
  if (!uid) return "Someone";
  if (userNameCache.has(uid)) return userNameCache.get(uid);
  let name = "Someone";
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) name = snap.data().name || name;
  } catch {
    // ignore
  }
  userNameCache.set(uid, name);
  return name;
};

const safeDocs = async (q) => {
  try {
    return (await getDocs(q)).docs;
  } catch (e) {
    console.warn("[notifications] query skipped:", e.message);
    return [];
  }
};

export const getNotificationsForUI = async (uid, maxItems = 50) => {
  if (!uid) return { notifications: [], unreadCount: 0 };
  const localRead = getLocalRead(uid);

  const [stored, incoming, outgoing, messages] = await Promise.all([
    safeDocs(query(collection(db, "users", uid, "notifications"), orderBy("createdAt", "desc"), limit(maxItems))),
    safeDocs(query(collection(db, "connection_requests"), where("toUserId", "==", uid))),
    safeDocs(query(collection(db, "connection_requests"), where("fromUserId", "==", uid))),
    safeDocs(query(collection(db, "personal_message_notifications"), where("receiverId", "==", uid))),
  ]);

  const items = [];

  stored.forEach((d) => {
    const data = d.data();
    items.push({
      _id: `n:${d.id}`,
      title: data.title || "Notification",
      body: data.body || "",
      type: data.type || "general",
      isRead: Boolean(data.read || data.isRead),
      createdAt: toDate(data.createdAt),
      link: data.link || "",
    });
  });

  for (const d of incoming) {
    const data = d.data();
    if (data.status !== "pending") continue;
    items.push({
      _id: `req:${d.id}`,
      title: "New connection request",
      body: `${await getUserName(data.fromUserId)} wants to connect with you.`,
      type: "connection_request",
      createdAt: toDate(data.createdAt),
      link: `/profile?id=${data.fromUserId}`,
    });
  }

  for (const d of outgoing) {
    const data = d.data();
    if (data.status !== "accepted") continue;
    items.push({
      _id: `acc:${d.id}`,
      title: "Request accepted",
      body: `${await getUserName(data.toUserId)} accepted your connection request. You can chat now.`,
      type: "connection_accepted",
      createdAt: toDate(data.updatedAt || data.createdAt),
      link: `/chat?mode=personal&to=${data.toUserId}`,
    });
  }

  messages.forEach((d) => {
    const data = d.data();
    items.push({
      _id: `msg:${d.id}`,
      title: `New message from ${data.senderName || "a student"}`,
      body: data.preview || "Sent you a message",
      type: "message",
      createdAt: toDate(data.createdAt),
      link: data.senderId ? `/chat?mode=personal&to=${data.senderId}` : "/chat",
    });
  });

  items.forEach((n) => {
    if (!n._id.startsWith("n:")) n.isRead = localRead.has(n._id);
  });
  items.sort((a, b) => b.createdAt - a.createdAt);
  const notifications = items.slice(0, maxItems).map((n) => ({
    ...n,
    id: n._id,
    message: n.body,
    read: n.isRead,
    createdAt: n.createdAt.toISOString(),
  }));
  return { notifications, unreadCount: notifications.filter((n) => !n.isRead).length };
};

export const markUiNotificationRead = async (uid, uiId) => {
  if (!uid || !uiId) return;
  if (uiId.startsWith("n:")) {
    await markNotificationAsRead(uid, uiId.slice(2)).catch(() => {});
    return;
  }
  const set = getLocalRead(uid);
  set.add(uiId);
  saveLocalRead(uid, set);
};

export const markAllUiNotificationsRead = async (uid, notifications = []) => {
  await Promise.all(notifications.filter((n) => !n.isRead).map((n) => markUiNotificationRead(uid, n._id)));
};
