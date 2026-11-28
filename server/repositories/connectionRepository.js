import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import userRepository from "./userRepository.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
    }
  );
};

export const normalizeConnection = (data = {}, docId = null) => {
  if (!data) return null;
  const id = docId || data.id || data._id;
  return {
    _id: id,
    id,
    fromUserId: data.fromUserId || data.requester,
    toUserId: data.toUserId || data.recipient,
    requester: data.fromUserId || data.requester,
    recipient: data.toUserId || data.recipient,
    status: data.status || "pending",
    message: data.message || "",
    createdAt: data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date(),
    updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt)) : new Date(),
  };
};

class ConnectionRepository {
  get collection() {
    return firestoreDb.collection("connection_requests");
  }

  async findById(id) {
    if (!id) return null;
    const docSnap = await this.collection.doc(id.toString()).get();
    if (!docSnap.exists) return null;
    return normalizeConnection(docSnap.data(), docSnap.id);
  }

  async findBetweenUsers(userIdA, userIdB) {
    const a = userIdA.toString();
    const b = userIdB.toString();

    const forwardSnap = await this.collection
      .where("fromUserId", "==", a)
      .where("toUserId", "==", b)
      .limit(1)
      .get();

    if (!forwardSnap.empty) {
      const doc = forwardSnap.docs[0];
      return normalizeConnection(doc.data(), doc.id);
    }

    const reverseSnap = await this.collection
      .where("fromUserId", "==", b)
      .where("toUserId", "==", a)
      .limit(1)
      .get();

    if (!reverseSnap.empty) {
      const doc = reverseSnap.docs[0];
      return normalizeConnection(doc.data(), doc.id);
    }

    return null;
  }

  async createRequest(fromUserId, toUserId, message = "") {
    const from = fromUserId.toString();
    const to = toUserId.toString();

    // Check if one already exists
    const existing = await this.findBetweenUsers(from, to);
    if (existing) {
      return existing;
    }

    const newDoc = {
      fromUserId: from,
      toUserId: to,
      requester: from,
      recipient: to,
      status: "pending",
      message: message.trim(),
      createdAt: getFieldValue().serverTimestamp(),
      updatedAt: getFieldValue().serverTimestamp(),
    };

    const docRef = await this.collection.add(newDoc);
    return normalizeConnection(newDoc, docRef.id);
  }

  async updateStatus(id, status) {
    const docRef = this.collection.doc(id.toString());
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;

    const data = docSnap.data();
    await docRef.set(
      {
        status,
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    // If accepted, ensure a 1:1 conversation chat session exists in Firestore
    if (status === "accepted") {
      const fromUid = data.fromUserId;
      const toUid = data.toUserId;
      if (fromUid && toUid) {
        const chatsCol = firestoreDb.collection("chats");
        const existingSnap = await chatsCol
          .where("participants", "array-contains", fromUid)
          .get();

        let chatExists = false;
        existingSnap.forEach((d) => {
          if ((d.data().participants || []).includes(toUid)) {
            chatExists = true;
          }
        });

        if (!chatExists) {
          await chatsCol.add({
            participants: [fromUid, toUid],
            lastMessage: "",
            lastMessageTime: getFieldValue().serverTimestamp(),
            unreadCounts: { [fromUid]: 0, [toUid]: 0 },
            createdAt: getFieldValue().serverTimestamp(),
          });
        }
      }
    }

    return normalizeConnection({ ...data, status }, id);
  }

  async findUserConnections(userId, requestedStatus = null) {
    const uid = userId.toString();
    const [outgoingSnap, incomingSnap] = await Promise.all([
      this.collection.where("fromUserId", "==", uid).get(),
      this.collection.where("toUserId", "==", uid).get(),
    ]);

    const allConnections = [];
    outgoingSnap.forEach((d) => allConnections.push(normalizeConnection(d.data(), d.id)));
    incomingSnap.forEach((d) => allConnections.push(normalizeConnection(d.data(), d.id)));

    // Populate user profile info for frontend compatibility
    const userCache = new Map();
    const getUserCached = async (targetId) => {
      if (!userCache.has(targetId)) {
        const u = await userRepository.findById(targetId);
        userCache.set(targetId, u);
      }
      return userCache.get(targetId);
    };

    const populated = await Promise.all(
      allConnections.map(async (c) => {
        const [requesterObj, recipientObj] = await Promise.all([
          getUserCached(c.fromUserId),
          getUserCached(c.toUserId),
        ]);
        return {
          ...c,
          requester: requesterObj || { _id: c.fromUserId, id: c.fromUserId, name: "Student" },
          recipient: recipientObj || { _id: c.toUserId, id: c.toUserId, name: "Student" },
        };
      })
    );

    const accepted = [];
    const pendingIncoming = [];
    const pendingOutgoing = [];

    populated.forEach((conn) => {
      const isOutgoing = conn.fromUserId === uid;
      if (conn.status === "accepted") {
        accepted.push(conn);
      } else if (conn.status === "pending") {
        if (isOutgoing) {
          pendingOutgoing.push(conn);
        } else {
          pendingIncoming.push(conn);
        }
      }
    });

    return { accepted, pendingIncoming, pendingOutgoing, all: populated };
  }

  async count(filter = {}) {
    try {
      let query = this.collection;
      if (filter.status) {
        query = query.where("status", "==", filter.status);
      }
      if (typeof query.count === "function") {
        const countSnap = await query.count().get();
        return countSnap.data().count;
      }
      const snap = await query.get();
      return snap.size;
    } catch (err) {
      logger.warn(`Connection count query fallback: ${err.message}`);
      return 0;
    }
  }

  async delete(id) {
    if (!id) return;
    await this.collection.doc(id.toString()).delete();
  }
}

export const connectionRepository = new ConnectionRepository();
export default connectionRepository;
