import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { getOrCreatePersonalChat } from "./chats";

const COLLECTION_NAME = "connection_requests";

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

  // Check if request already exists
  const colRef = collection(db, COLLECTION_NAME);
  const q1 = query(colRef, where("fromUserId", "==", fromUserId), where("toUserId", "==", toUserId));
  const snap1 = await getDocs(q1);
  if (!snap1.empty) {
    const existing = snap1.docs[0].data();
    if (existing.status === "pending") throw new Error("Request already sent and pending");
    if (existing.status === "accepted") throw new Error("Already connected with this user");
  }

  const q2 = query(colRef, where("fromUserId", "==", toUserId), where("toUserId", "==", fromUserId));
  const snap2 = await getDocs(q2);
  if (!snap2.empty) {
    const existing = snap2.docs[0].data();
    if (existing.status === "pending") {
      // Auto-accept if reciprocal request exists
      await updateDoc(doc(db, COLLECTION_NAME, snap2.docs[0].id), {
        status: "accepted",
        updatedAt: serverTimestamp(),
      });
      await getOrCreatePersonalChat(fromUserId, toUserId);
      return { id: snap2.docs[0].id, status: "accepted" };
    }
    if (existing.status === "accepted") throw new Error("Already connected with this user");
  }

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
  if (data.toUserId !== currentUserId && data.fromUserId !== currentUserId) {
    throw new Error("Not authorized to accept this connection request");
  }

  await updateDoc(reqRef, {
    status: "accepted",
    updatedAt: serverTimestamp(),
  });

  // Ensure personal chat exists between both users
  const chat = await getOrCreatePersonalChat(data.fromUserId, data.toUserId);
  return { requestId, chatId: chat.id, status: "accepted" };
};

/**
 * Reject a connection request
 */
export const rejectConnectionRequest = async (requestId, currentUserId) => {
  const reqRef = doc(db, COLLECTION_NAME, requestId);
  const snap = await getDoc(reqRef);
  if (!snap.exists()) throw new Error("Connection request not found");

  await updateDoc(reqRef, {
    status: "rejected",
    updatedAt: serverTimestamp(),
  });

  return { requestId, status: "rejected" };
};
