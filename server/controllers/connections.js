import connectionRepository from "../repositories/connectionRepository.js";
import userRepository from "../repositories/userRepository.js";
import notificationRepository from "../repositories/notificationRepository.js";
import logger from "../utils/logger.js";

// Helper to notify user via Socket.io
const emitToUser = (req, userId, event, payload) => {
  const io = req.app.get("io");
  if (io && userId) {
    io.to(userId.toString()).emit(event, payload);
  }
};

// @desc    Get all connections for the authenticated user
// @route   GET /api/connections
// @access  Private
export const getConnections = async (req, res, next) => {
  try {
    const userId = req.user.uid || req.user._id;
    const { status } = req.query;

    const result = await connectionRepository.findUserConnections(userId, status);

    res.json({
      connections: result.all,
      count: result.all.length,
      accepted: result.accepted,
      pendingIncoming: result.pendingIncoming,
      pendingOutgoing: result.pendingOutgoing,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Send a connection request
// @route   POST /api/connections/request
// @access  Private
export const sendConnectionRequest = async (req, res, next) => {
  try {
    const requesterId = (req.user.uid || req.user._id).toString();
    const { recipientId, message } = req.body;

    if (!recipientId) {
      res.status(400);
      throw new Error("Recipient ID is required");
    }

    if (requesterId === recipientId.toString()) {
      res.status(400);
      throw new Error("You cannot send a connection request to yourself");
    }

    const recipientUser = await userRepository.findById(recipientId);
    if (!recipientUser) {
      res.status(404);
      throw new Error("Target user not found");
    }

    const existing = await connectionRepository.findBetweenUsers(requesterId, recipientId);
    if (existing) {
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

      // Re-open rejected request
      const updated = await connectionRepository.updateStatus(existing.id, "pending");
      const populated = {
        ...updated,
        requester: req.user,
        recipient: recipientUser,
      };

      const notif = await notificationRepository.create({
        userId: recipientId,
        type: "connection_request",
        title: "New Connection Request",
        message: `${req.user.name} sent you a connection request`,
        relatedId: existing.id,
      });

      emitToUser(req, recipientId, "notification", notif);
      emitToUser(req, recipientId, "connection_request", populated);

      return res.status(200).json(populated);
    }

    const newConnection = await connectionRepository.createRequest(requesterId, recipientId, message);
    const populated = {
      ...newConnection,
      requester: req.user,
      recipient: recipientUser,
    };

    const notif = await notificationRepository.create({
      userId: recipientId,
      type: "connection_request",
      title: "New Connection Request",
      message: `${req.user.name} sent you a connection request`,
      relatedId: newConnection.id,
    });

    emitToUser(req, recipientId, "notification", notif);
    emitToUser(req, recipientId, "connection_request", populated);

    logger.info(`Connection request sent from ${requesterId} to ${recipientId}`);
    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};

// @desc    Update connection status (accept, reject, block)
// @route   PATCH /api/connections/:id
// @access  Private
export const updateConnectionStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const currentUid = (req.user.uid || req.user._id).toString();

    if (!id) {
      res.status(400);
      throw new Error("Connection ID is required");
    }

    if (!["accepted", "rejected", "blocked"].includes(status)) {
      res.status(400);
      throw new Error("Invalid status. Allowed values: accepted, rejected, blocked");
    }

    const connection = await connectionRepository.findById(id);
    if (!connection) {
      res.status(404);
      throw new Error("Connection request not found");
    }

    const isRecipient = connection.toUserId === currentUid || connection.recipient === currentUid;
    const isRequester = connection.fromUserId === currentUid || connection.requester === currentUid;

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

    const updated = await connectionRepository.updateStatus(id, status);

    const [requesterUser, recipientUser] = await Promise.all([
      userRepository.findById(connection.fromUserId),
      userRepository.findById(connection.toUserId),
    ]);

    const populated = {
      ...updated,
      requester: requesterUser || { _id: connection.fromUserId, name: "Student" },
      recipient: recipientUser || { _id: connection.toUserId, name: "Student" },
    };

    if (status === "accepted") {
      const notif = await notificationRepository.create({
        userId: connection.fromUserId,
        type: "connection_accepted",
        title: "Connection Accepted",
        message: `${req.user.name} accepted your connection request!`,
        relatedId: connection.id,
      });

      emitToUser(req, connection.fromUserId, "notification", notif);
      emitToUser(req, connection.fromUserId, "connection_accepted", populated);
    }

    logger.info(`Connection ${id} status updated to ${status} by ${currentUid}`);
    res.json(populated);
  } catch (error) {
    next(error);
  }
};

// @desc    Delete/cancel a connection
// @route   DELETE /api/connections/:id
// @access  Private
export const removeConnection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const currentUid = (req.user.uid || req.user._id).toString();

    const connection = await connectionRepository.findById(id);
    if (!connection) {
      res.status(404);
      throw new Error("Connection not found");
    }

    const isRecipient = connection.toUserId === currentUid;
    const isRequester = connection.fromUserId === currentUid;

    if (!isRecipient && !isRequester) {
      res.status(403);
      throw new Error("Not authorized to remove this connection");
    }

    await connectionRepository.delete(id);
    logger.info(`Connection ${id} deleted by ${currentUid}`);
    res.json({ message: "Connection removed successfully" });
  } catch (error) {
    next(error);
  }
};

// @desc    Get connection status between current user and target user
// @route   GET /api/connections/status/:targetUserId
// @access  Private
export const getConnectionStatus = async (req, res, next) => {
  try {
    const currentUid = (req.user.uid || req.user._id).toString();
    const { targetUserId } = req.params;

    if (!targetUserId) {
      res.status(400);
      throw new Error("Target user ID is required");
    }

    if (currentUid === targetUserId.toString()) {
      return res.json({ status: "self", connectionId: null });
    }

    const connection = await connectionRepository.findBetweenUsers(currentUid, targetUserId);

    if (!connection) {
      return res.json({ status: "none", connectionId: null });
    }

    let status = connection.status;
    if (connection.status === "pending") {
      status = connection.fromUserId === currentUid ? "pending_sent" : "pending_received";
    }

    res.json({
      status,
      connectionId: connection.id,
      connection,
    });
  } catch (error) {
    next(error);
  }
};
