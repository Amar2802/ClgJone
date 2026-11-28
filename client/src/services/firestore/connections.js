import {
  collection,
  doc,
  getDocs,
  getDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { getOrCreatePersonalChat } from "./chats";
import { mapFirestoreUserToAppUser } from "./users";

// Same collection and fields the mobile app uses (fromUserId / toUserId / status)
const COLLECTION_NAME = "connection_requests";

const toDate = (v) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);

// Small cache so a list of 20 requests doesn't read the same profile 20 times
const profileCache = new Map();
const getProfileSummary = async (uid) => {
  if (!uid) return { _id: "", uid: "", name: "Student" };
  if (profileCache.has(uid)) return profileCache.get(uid);
  let summary = { _id: uid, uid, id: uid, name: "Student", profileImage: "", profile: {} };
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) summary = mapFirestoreUserToAppUser(snap.data(), uid);
  } catch {
    // profile unreadable - keep the placeholder
  }
  profileCache.set(uid, summary);
  return summary;
};

/** Shape the website pages expect: { _id, status, requester: {...}, recipient: {...} } */
const toUiConnection = async (conn) => {
  const [requester, recipient] = await Promise.all([
    getProfileSummary(conn.fromUserId),
    getProfileSummary(conn.toUserId),
  ]);
  return {
    ...conn,
    _id: conn.id,
    requester,
    recipient,
    createdAt: toDate(conn.createdAt),
    updatedAt: toDate(conn.updatedAt),
  };
};

/**
 * Connections for the website lists (Dashboard, Discover, Roommates):
 * { connections, accepted, pendingIncoming, pendingOutgoing } with user profiles filled in.
 */
export const getConnectionsForUI = async (uid) => {
  const raw = await getUserConnections(uid);
  const all = await Promise.all(raw.connections.map(toUiConnection));
  const byId = new Map(all.map((c) => [c.id, c]));
  const pick = (list) => list.map((c) => byId.get(c.id)).filter(Boolean);
  return {
    connections: all,
    count: all.length,
    accepted: pick(raw.accepted),
    pendingIncoming: pick(raw.pendingIncoming),
    pendingOutgoing: pick(raw.pendingOutgoing),
  };
};

/** Find the request between two users, whichever of them sent it. */
const findRequestBetween = async (a, b) => {
  const colRef = collection(db, COLLECTION_NAME);
  const [s1, s2] = await Promise.all([
    getDocs(query(colRef, where("fromUserId", "==", a), where("toUserId", "==", b))),
    getDocs(query(colRef, where("fromUserId", "==", b), where("toUserId", "==", a))),
  ]);
  const docs = [...s1.docs, ...s2.docs].map((d) => ({ id: d.id, ...d.data() }));
  // Prefer an accepted one, then pending, then anything else
  const rank = { accepted: 0, pending: 1 };
  docs.sort((x, y) => (rank[x.status] ?? 2) - (rank[y.status] ?? 2));
  return docs;
};

/**
 * Connection status between me and another user:
 * "none" | "pending_sent" | "pending_received" | "accepted" | "rejected"
 */
export const getConnectionStatusForUI = async (uid, otherUid) => {
  if (!uid || !otherUid) return { status: "none", connectionId: null };
  if (uid === otherUid) return { status: "self", connectionId: null };
  const [req] = await findRequestBetween(uid, otherUid);
  if (!req) return { status: "none", connectionId: null };
  let status = req.status;
  if (status === "pending") status = req.fromUserId === uid ? "pending_sent" : "pending_received";
  return { status, connectionId: req.id, connection: req };
};

/** True only when the two users have an accepted connection (required to chat). */
export const areConnected = async (uid, otherUid) =>
  (await getConnectionStatusForUI(uid, otherUid)).status === "accepted";

/** Cancel my pending request / remove a connection (either user may delete). */
export const cancelConnection = async (connectionId) => {
  if (!connectionId) return;
  await deleteDoc(doc(db, COLLECTION_NAME, connectionId));
};

/**
 * Fetch all connections for a user
 */
export const getUserConnections = async (uid) => {
  if (!uid) return { accepted: [], pendingIncoming: [], pendingOutgoing: [] };

  const colRef = collection(db, COLLECTION_NAME);
  const qFrom = query(colRef, where("fromUserId", "==", uid));
  const qTo = query(colRef, where("toUserId", "==", uid));

  const [snapFrom, snapTo] = await Promise.all([getDocs(qFrom), getDocs(qTo)]);

  const allDocs = new Map();
  snapFrom.docs.forEach((d) => allDocs.set(d.id, { id: d.id, ...d.data() }));
  snapTo.docs.forEach((d) => allDocs.set(d.id, { id: d.id, ...d.data() }));

  const accepted = [];
  const pendingIncoming = [];
  const pendingOutgoing = [];

  allDocs.forEach((conn) => {
    const isSender = conn.fromUserId === uid;
    if (conn.status === "accepted") {
      accepted.push(conn);
    } else if (conn.status === "pending") {
      if (isSender) {
        pendingOutgoing.push(conn);
      } else {
        pendingIncoming.push(conn);
      }
    }
  });

  return {
    connections: Array.from(allDocs.values()),
    accepted,
    pendingIncoming,
    pendingOutgoing,
  };
};

/**
 * Real-time subscription to connection requests for current user
 */
export const subscribeToConnections = (uid, onUpdate, onError) => {
  if (!uid) return () => {};

  const colRef = collection(db, COLLECTION_NAME);
  const qFrom = query(colRef, where("fromUserId", "==", uid));
  const qTo = query(colRef, where("toUserId", "==", uid));

  let fromList = [];
  let toList = [];

  const notify = () => {
    const allDocs = new Map();
    fromList.forEach((d) => allDocs.set(d.id, d));
    toList.forEach((d) => allDocs.set(d.id, d));

    const accepted = [];
    const pendingIncoming = [];
    const pendingOutgoing = [];

    allDocs.forEach((conn) => {
      const isSender = conn.fromUserId === uid;
      if (conn.status === "accepted") {
        accepted.push(conn);
      } else if (conn.status === "pending") {
        if (isSender) {
          pendingOutgoing.push(conn);
        } else {
          pendingIncoming.push(conn);
        }
      }
    });

    onUpdate({
      connections: Array.from(allDocs.values()),
      accepted,
      pendingIncoming,
      pendingOutgoing,
    });
  };

  const unsubFrom = onSnapshot(
    qFrom,
    (snap) => {
      fromList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      notify();
    },
    onError
  );

  const unsubTo = onSnapshot(
    qTo,
    (snap) => {
      toList = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      notify();
    },
    onError
  );

  return () => {
    unsubFrom();
    unsubTo();
  };
};

/**
 * Send a connection request from current user to target user
 */
export const sendConnectionRequest = async (fromUserId, toUserId, message = "") => {
  if (!fromUserId || !toUserId) throw new Error("fromUserId and toUserId required");
  if (fromUserId === toUserId) throw new Error("Cannot send request to yourself");

  const colRef = collection(db, COLLECTION_NAME);
  const existing = await findRequestBetween(fromUserId, toUserId);

  for (const req of existing) {
    if (req.status === "accepted") throw new Error("Already connected with this user");
    if (req.status === "pending" && req.fromUserId === fromUserId) {
      throw new Error("Request already sent and pending");
    }
    if (req.status === "pending" && req.toUserId === fromUserId) {
      // They already asked me - sending back = accepting their request
      await updateDoc(doc(db, COLLECTION_NAME, req.id), {
        status: "accepted",
        updatedAt: serverTimestamp(),
      });
      await getOrCreatePersonalChat(fromUserId, toUserId);
      return { id: req.id, status: "accepted" };
    }
  }

  // Old rejected requests would block a new one (on mobile too) - clear them first
  await Promise.all(
    existing.filter((r) => r.status === "rejected").map((r) => deleteDoc(doc(db, COLLECTION_NAME, r.id)).catch(() => {}))
  );

  const docRef = await addDoc(colRef, {
    fromUserId,
    toUserId,
    status: "pending",
    message: message || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return { id: docRef.id, fromUserId, toUserId, status: "pending" };
};

/**
 * Accept a connection request and automatically initialize or open chat
 */
export const acceptConnectionRequest = async (requestId, currentUserId) => {
  const reqRef = doc(db, COLLECTION_NAME, requestId);
  const snap = await getDoc(reqRef);
  if (!snap.exists()) throw new Error("Connection request not found");

  const data = snap.data();
  // Only the person who RECEIVED the request can accept it (same as mobile + Firestore rules)
  if (data.toUserId !== currentUserId) {
    throw new Error("Only the person who received this request can accept it");
  }

  await updateDoc(reqRef, {
    status: "accepted",
    updatedAt: serverTimestamp(),
  });

  // Ensure personal chat exists between both users (query must start from MY uid for the rules)
  const chat = await getOrCreatePersonalChat(currentUserId, data.fromUserId);
  return { requestId, chatId: chat.id, status: "accepted" };
};

/**
 * Reject a connection request
 */
export const rejectConnectionRequest = async (requestId, currentUserId) => {
  const reqRef = doc(db, COLLECTION_NAME, requestId);
  const snap = await getDoc(reqRef);
  if (!snap.exists()) throw new Error("Connection request not found");
  if (snap.data().toUserId !== currentUserId) {
    throw new Error("Only the person who received this request can reject it");
  }

  await updateDoc(reqRef, {
    status: "rejected",
    updatedAt: serverTimestamp(),
  });

  return { requestId, status: "rejected" };
};
