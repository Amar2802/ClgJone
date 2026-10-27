import mongoose from "mongoose";
import Connection from "../models/Connection.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import logger from "../utils/logger.js";
import { syncConnectionToFirestore } from "../services/firestoreService.js";

// Helper to notify user via Socket.io
const emitToUser = (req, userId, event, payload) => {
  const io = req.app.get("io");
  if (io && userId) {
    const data = typeof payload?.toJSON === "function" ? payload.toJSON() : payload;
    io.to(userId.toString()).emit(event, data);
  }
};

// @desc    Get all connections for the authenticated user
// @route   GET /api/connections
// @access  Private
export const getConnections = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { status } = req.query;

    const query = {
      $or: [{ requester: userId }, { recipient: userId }],
    };

    if (status) {
      query.status = status;
    }

    const queryExec = Connection.find(query)
      .populate("requester", "name email profileImage profile preferences")
      .populate("recipient", "name email profileImage profile preferences")
      .sort({ updatedAt: -1 });

    const connections = typeof queryExec?.lean === "function" ? await queryExec.lean() : await queryExec;

    const accepted = [];
    const pendingIncoming = [];
    const pendingOutgoing = [];

    connections.forEach((conn) => {
      const isRequester = conn.requester?._id?.toString() === userId.toString();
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

// @desc    Send a connection request
// @route   POST /api/connections/request
// @access  Private
export const sendConnectionRequest = async (req, res, next) => {
  try {
    const requesterId = req.user._id;
    const { recipientId, message } = req.body;

    if (!recipientId) {
      res.status(400);
      throw new Error("Recipient ID is required");
    }

    if (!mongoose.Types.ObjectId.isValid(recipientId)) {
      res.status(400);
      throw new Error("Invalid recipient ID format");
    }

    if (requesterId.toString() === recipientId.toString()) {
      res.status(400);
      throw new Error("You cannot send a connection request to yourself");
    }

    const recipientUser = await User.findById(recipientId);
    if (!recipientUser) {
      res.status(404);
      throw new Error("Target user not found");
    }

    // Check for existing connection between the two users
    let existing = await Connection.findOne({
      $or: [
        { requester: requesterId, recipient: recipientId },
        { requester: recipientId, recipient: requesterId },
      ],
    });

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

      // If rejected earlier, allow re-requesting
      existing.requester = requesterId;
      existing.recipient = recipientId;
      existing.status = "pending";
      existing.message = message || "";
      await existing.save();

      const populated = await Connection.findById(existing._id)
        .populate("requester", "name email profileImage profile preferences")
        .populate("recipient", "name email profileImage profile preferences");

      const notif = await Notification.create({
        user: recipientId,
        type: "connection_request",
        title: "New Connection Request",
        body: `${req.user.name} sent you a connection request`,
        link: `/dashboard?tab=roommates`,
        metadata: {
          connectionId: existing._id.toString(),
          requesterId: requesterId.toString(),
        },
      });

      emitToUser(req, recipientId, "notification", notif);
      emitToUser(req, recipientId, "connection_request", populated);
      syncConnectionToFirestore(existing, req.user, recipientUser).catch(() => {});

      return res.status(200).json(populated);
    }

    const newConnection = await Connection.create({
      requester: requesterId,
      recipient: recipientId,
      status: "pending",
      message: message || "",
    });

    const populated = await Connection.findById(newConnection._id)
      .populate("requester", "name email profileImage profile preferences")
      .populate("recipient", "name email profileImage profile preferences");

    const notif = await Notification.create({
      user: recipientId,
      type: "connection_request",
      title: "New Connection Request",
      body: `${req.user.name} sent you a connection request`,
      link: `/dashboard?tab=roommates`,
      metadata: {
        connectionId: newConnection._id.toString(),
        requesterId: requesterId.toString(),
      },
    });

    emitToUser(req, recipientId, "notification", notif);
    emitToUser(req, recipientId, "connection_request", populated);
    syncConnectionToFirestore(newConnection, req.user, recipientUser).catch(() => {});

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
    const userId = req.user._id.toString();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400);
      throw new Error("Invalid connection ID format");
    }

    if (!["accepted", "rejected", "blocked"].includes(status)) {
      res.status(400);
      throw new Error("Invalid status. Allowed values: accepted, rejected, blocked");
    }

    const connection = await Connection.findById(id);
    if (!connection) {
      res.status(404);
      throw new Error("Connection request not found");
    }

    const isRecipient = connection.recipient.toString() === userId;
    const isRequester = connection.requester.toString() === userId;

    if (!isRecipient && !isRequester) {
      res.status(403);
      throw new Error("You are not authorized to update this connection");
    }

    // Only the recipient can accept or reject a pending request
    if ((status === "accepted" || status === "rejected") && !isRecipient) {
      res.status(403);
      throw new Error("Only the recipient can accept or reject a connection request");
    }

    if (connection.status === "blocked" && status !== "blocked") {
      res.status(400);
      throw new Error("Blocked connections cannot be updated");
    }

    connection.status = status;
    await connection.save();

    const populated = await Connection.findById(connection._id)
      .populate("requester", "name email profileImage profile preferences")
      .populate("recipient", "name email profileImage profile preferences");

    if (status === "accepted") {
      const notif = await Notification.create({
        user: connection.requester,
        type: "connection_accepted",
        title: "Connection Accepted",
        body: `${req.user.name} accepted your connection request!`,
        link: `/chat?to=${userId}`,
        metadata: {
          connectionId: connection._id.toString(),
          peerId: userId,
        },
      });

      emitToUser(req, connection.requester, "notification", notif);
      emitToUser(req, connection.requester, "connection_accepted", populated);
    }

    syncConnectionToFirestore(connection, populated.requester, populated.recipient).catch(() => {});

    logger.info(`Connection ${id} status updated to ${status} by ${userId}`);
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
    const userId = req.user._id.toString();

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400);
      throw new Error("Invalid connection ID format");
    }

    const connection = await Connection.findById(id);
    if (!connection) {
      res.status(404);
      throw new Error("Connection not found");
    }

    const isRecipient = connection.recipient.toString() === userId;
    const isRequester = connection.requester.toString() === userId;

    if (!isRecipient && !isRequester) {
      res.status(403);
      throw new Error("Not authorized to remove this connection");
    }

    await Connection.findByIdAndDelete(id);
    logger.info(`Connection ${id} deleted by ${userId}`);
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
    const userId = req.user._id.toString();
    const { targetUserId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      res.status(400);
      throw new Error("Invalid target user ID format");
    }

    if (userId === targetUserId) {
      return res.json({ status: "self", connectionId: null });
    }

    const query = Connection.findOne({
      $or: [
        { requester: userId, recipient: targetUserId },
        { requester: targetUserId, recipient: userId },
      ],
    });
    const connection = typeof query?.lean === "function" ? await query.lean() : await query;

    if (!connection) {
      return res.json({ status: "none", connectionId: null });
    }

    let status = connection.status;
    if (connection.status === "pending") {
      status = connection.requester.toString() === userId ? "pending_sent" : "pending_received";
    }

    res.json({
      status,
      connectionId: connection._id,
      connection,
    });
  } catch (error) {
    next(error);
  }
};
