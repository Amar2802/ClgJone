import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, batchGetUsersMap, pickPublicUserSummary } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

const emitToUser = (req, userId, event, payload) => {
  const io = req.app.get("io");
  if (io && userId) {
    io.to(String(userId)).emit(event, payload);
  }
};

const hydrateConnections = async (connections, db) => {
  const userIds = [];
  connections.forEach((c) => {
    if (c.requester) userIds.push(c.requester);
    if (c.recipient) userIds.push(c.recipient);
  });
  const usersMap = await batchGetUsersMap(userIds, db);

  return connections.map((conn) => {
    const requesterObj = usersMap.get(conn.requester);
    const recipientObj = usersMap.get(conn.recipient);
    return {
      ...conn,
      requester: requesterObj ? pickPublicUserSummary(requesterObj) : { _id: conn.requester, uid: conn.requester },
      recipient: recipientObj ? pickPublicUserSummary(recipientObj) : { _id: conn.recipient, uid: conn.recipient },
    };
  });
};

export const getConnections = async (req, res, next) => {
  try {
    const userId = req.user.uid;
    const { status } = req.query;
    const db = getFirestoreDb();

    const snap = await db
      .collection("connections")
      .where("participants", "array-contains", userId)
      .get();

    let rawConnections = snap.docs.map(docToObj);
    if (status) {
      rawConnections = rawConnections.filter((c) => c.status === status);
    }
    rawConnections.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

    const connections = await hydrateConnections(rawConnections, db);

    const accepted = [];
    const pendingIncoming = [];
    const pendingOutgoing = [];

    connections.forEach((conn) => {
      const requesterUid = conn.requester?.uid || conn.requester?._id || conn.requester;
      const isRequester = requesterUid === userId;
      if (conn.status === "accepted") {
        accepted.push(conn);
      } else if (conn.status === "pending") {
        if (isRequester) {
          pendingOutgoing.push(conn);
        } else {
          pendingIncoming.push(conn);
        }
      }
    });

    res.json({
      connections,
      count: connections.length,
      accepted,
      pendingIncoming,
      pendingOutgoing,
    });
  } catch (error) {
    next(error);
  }
};

export const sendConnectionRequest = async (req, res, next) => {
  try {
    const requesterId = req.user.uid;
    const { recipientId, message } = req.body;

    if (!recipientId || typeof recipientId !== "string" || !recipientId.trim()) {
      res.status(400);
      throw new Error("Recipient ID is required");
    }
    if (requesterId === recipientId) {
      res.status(400);
      throw new Error("You cannot send a connection request to yourself");
    }

    const db = getFirestoreDb();
    const recipientDoc = await db.collection("users").doc(recipientId).get();
    if (!recipientDoc.exists) {
      res.status(404);
      throw new Error("Target user not found");
    }

    const existingSnap = await db
      .collection("connections")
      .where("participants", "array-contains", requesterId)
      .get();

    const existingDoc = existingSnap.docs.find((d) => {
      const data = d.data();
      return (
        (data.requester === requesterId && data.recipient === recipientId) ||
        (data.requester === recipientId && data.recipient === requesterId)
      );
    });

    let connectionObj;
    let statusCode = 201;

    if (existingDoc) {
      const existing = docToObj(existingDoc);
      if (existing.status === "accepted") {
        res.status(400);
        throw new Error("You are already connected with this user");
      }
      if (existing.status === "pending") {
        res.status(400);
        throw new Error("A connection request is already pending between you and this user");
      }
      if (existing.status === "blocked") {
        res.status(403);
        throw new Error("Unable to connect with this user");
      }

      await existingDoc.ref.update({
        requester: requesterId,
        recipient: recipientId,
        participants: [requesterId, recipientId],
        status: "pending",
        message: message || "",
        updatedAt: FieldValue.serverTimestamp(),
      });
      const updated = await existingDoc.ref.get();
      connectionObj = docToObj(updated);
      statusCode = 200;
    } else {
      const now = FieldValue.serverTimestamp();
      const ref = await db.collection("connections").add({
        requester: requesterId,
        recipient: recipientId,
        participants: [requesterId, recipientId],
        status: "pending",
        message: message || "",
        createdAt: now,
        updatedAt: now,
      });
      const created = await ref.get();
      connectionObj = docToObj(created);
    }

    const [populated] = await hydrateConnections([connectionObj], db);

    const notifRef = await db.collection("notifications").add({
      user: recipientId,
      type: "connection_request",
      title: "New Connection Request",
      body: `${req.user.name} sent you a connection request`,
      link: "/dashboard?tab=roommates",
      metadata: {
        connectionId: populated._id,
        requesterId,
      },
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const notifSnap = await notifRef.get();
    emitToUser(req, recipientId, "notification", docToObj(notifSnap));
    emitToUser(req, recipientId, "connection_request", populated);

    logger.info(`Connection request sent from ${requesterId} to ${recipientId}`);
    res.status(statusCode).json(populated);
  } catch (error) {
    next(error);
  }
};

export const updateConnectionStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user.uid;

    if (!["accepted", "rejected", "blocked"].includes(status)) {
      res.status(400);
      throw new Error("Invalid status. Allowed values: accepted, rejected, blocked");
    }

    const db = getFirestoreDb();
    const connRef = db.collection("connections").doc(id);
    const connDoc = await connRef.get();
    if (!connDoc.exists) {
      res.status(404);
      throw new Error("Connection request not found");
    }

    const connection = docToObj(connDoc);
    const isRecipient = connection.recipient === userId;
    const isRequester = connection.requester === userId;

    if (!isRecipient && !isRequester) {
      res.status(403);
      throw new Error("You are not authorized to update this connection");
    }
    if ((status === "accepted" || status === "rejected") && !isRecipient) {
      res.status(403);
      throw new Error("Only the recipient can accept or reject a connection request");
    }
    if (connection.status === "blocked" && status !== "blocked") {
      res.status(400);
      throw new Error("Blocked connections cannot be updated");
    }

    await connRef.update({
      status,
      updatedAt: FieldValue.serverTimestamp(),
    });
    const updatedSnap = await connRef.get();
    const [populated] = await hydrateConnections([docToObj(updatedSnap)], db);

    if (status === "accepted") {
      const notifRef = await db.collection("notifications").add({
        user: connection.requester,
        type: "connection_accepted",
        title: "Connection Accepted",
        body: `${req.user.name} accepted your connection request!`,
        link: `/chat?to=${userId}`,
        metadata: {
          connectionId: id,
          peerId: userId,
        },
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      const notifSnap = await notifRef.get();
      emitToUser(req, connection.requester, "notification", docToObj(notifSnap));
      emitToUser(req, connection.requester, "connection_accepted", populated);
    }

    logger.info(`Connection ${id} status updated to ${status} by ${userId}`);
    res.json(populated);
  } catch (error) {
    next(error);
  }
};

export const removeConnection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.uid;
    const db = getFirestoreDb();

    const connRef = db.collection("connections").doc(id);
    const connDoc = await connRef.get();
    if (!connDoc.exists) {
      res.status(404);
      throw new Error("Connection not found");
    }

    const connection = docToObj(connDoc);
    if (connection.recipient !== userId && connection.requester !== userId) {
      res.status(403);
      throw new Error("Not authorized to remove this connection");
    }

    await connRef.delete();
    logger.info(`Connection ${id} deleted by ${userId}`);
    res.json({ message: "Connection removed successfully" });
  } catch (error) {
    next(error);
  }
};

export const getConnectionStatus = async (req, res, next) => {
  try {
    const userId = req.user.uid;
    const { targetUserId } = req.params;

    if (!targetUserId || !targetUserId.trim()) {
      res.status(400);
      throw new Error("Invalid target user ID");
    }
    if (userId === targetUserId) {
      return res.json({ status: "self", connectionId: null });
    }

    const db = getFirestoreDb();
    const snap = await db
      .collection("connections")
      .where("participants", "array-contains", userId)
      .get();

    const match = snap.docs
      .map(docToObj)
      .find(
        (c) =>
          (c.requester === userId && c.recipient === targetUserId) ||
          (c.requester === targetUserId && c.recipient === userId)
      );

    if (!match) {
      return res.json({ status: "none", connectionId: null });
    }

    let status = match.status;
    if (match.status === "pending") {
      status = match.requester === userId ? "pending_sent" : "pending_received";
    }

    res.json({
      status,
      connectionId: match._id,
      connection: match,
    });
  } catch (error) {
    next(error);
  }
};
