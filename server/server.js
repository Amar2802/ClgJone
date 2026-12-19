import "./utils/config.js";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import helmet from "helmet";
import { initFirebaseAdmin, getFirestoreDb } from "./config/firebaseAdmin.js";
import { verifyFirebaseToken } from "./middleware/auth.js";
import logger from "./utils/logger.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { authLimiter, apiLimiter } from "./middleware/rateLimiter.js";
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import messageRoutes from "./routes/messageRoutes.js";
import eventRoutes from "./routes/eventRoutes.js";
import aiRoutes from "./routes/aiRoutes.js";
import collegeRoutes from "./routes/collegeRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import communityRoutes from "./routes/communityRoutes.js";
import connectionRoutes from "./routes/connectionRoutes.js";
import statsRoutes from "./routes/statsRoutes.js";

if (process.env.NODE_ENV !== "test") {
  initFirebaseAdmin();
}

const app = express();
app.set("trust proxy", 1);
const server = http.createServer(app);

app.use(helmet());

const rawOrigins = [
  process.env.CLIENT_URL,
  "https://clgjone-web.vercel.app",
  "https://clgjone-client.vercel.app",
  "http://localhost:3000",
  "http://localhost:5173",
].filter(Boolean);

const allowedOrigins = Array.from(
  new Set(
    rawOrigins.flatMap((o) =>
      o.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)
    )
  )
);

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  const normalizedOrigin = origin.replace(/\/+$/, "");
  return allowedOrigins.includes(normalizedOrigin) || process.env.NODE_ENV !== "production";
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Not allowed by CORS: ${origin}`));
      }
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    credentials: true,
  })
);

app.use(express.json({ limit: "2mb" }));

const io = new Server(server, {
  pingTimeout: 60000,
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Not allowed by CORS: ${origin}`));
      }
    },
    methods: ["GET", "POST"],
    credentials: true,
  },
});

io.use(async (socket, next) => {
  try {
    const authToken =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization?.startsWith("Bearer ")
        ? socket.handshake.headers.authorization.split(" ")[1]
        : null);

    if (!authToken) {
      return next(new Error("Authentication token required"));
    }

    const decoded = await verifyFirebaseToken(authToken);
    socket.userId = decoded.uid;
    return next();
  } catch (err) {
    logger.warn(`Socket authentication failed: ${err.message}`);
    return next(new Error("Invalid authentication token"));
  }
});

const userSockets = new Map();

const getOnlineUserIds = () => Array.from(userSockets.keys());

const setUserPresenceInDb = async (uid, isOnline) => {
  if (!uid || process.env.NODE_ENV === "test") return;
  try {
    const db = getFirestoreDb();
    const userRef = db.collection("users").doc(uid);
    const snap = await userRef.get();
    if (!snap.exists) return;
    if (snap.data()?.privacySettings?.showOnlineStatus === false) return;
    await userRef.update({
      isOnline,
      lastSeen: new Date().toISOString(),
    });
  } catch (err) {
    logger.warn(`Presence update failed for ${uid}: ${err.message}`);
  }
};

io.on("connection", (socket) => {
  const authenticatedUid = socket.userId;
  if (authenticatedUid) {
    socket.join(authenticatedUid);
    if (!userSockets.has(authenticatedUid)) {
      userSockets.set(authenticatedUid, new Set());
      setUserPresenceInDb(authenticatedUid, true);
      socket.broadcast.emit("user_online", { userId: authenticatedUid });
    }
    userSockets.get(authenticatedUid).add(socket.id);
    socket.emit("presence_snapshot", { onlineUserIds: getOnlineUserIds() });
  }
  logger.info(`Socket connected: ${socket.id} (uid: ${authenticatedUid})`);

  socket.on("setup", () => {
    if (authenticatedUid) {
      socket.join(authenticatedUid);
      if (!userSockets.has(authenticatedUid)) {
        userSockets.set(authenticatedUid, new Set());
      }
      userSockets.get(authenticatedUid).add(socket.id);
      socket.emit("connected");
      socket.emit("presence_snapshot", { onlineUserIds: getOnlineUserIds() });
    }
  });

  socket.on("get_presence", () => {
    socket.emit("presence_snapshot", { onlineUserIds: getOnlineUserIds() });
  });

  socket.on("join_community", async (roomId) => {
    if (!roomId || !authenticatedUid) return;
    try {
      if (String(roomId) !== "global") {
        const db = getFirestoreDb();
        const commDoc = await db.collection("communities").doc(String(roomId)).get();
        if (commDoc.exists) {
          const members = commDoc.data()?.members || [];
          if (!members.includes(authenticatedUid)) {
            logger.warn(`Unauthorized community join attempt by ${authenticatedUid} for ${roomId}`);
            return;
          }
        }
      }
      socket.join(`community:${roomId}`);
      logger.info(`User ${authenticatedUid} joined community room ${roomId}`);
    } catch (err) {
      logger.error(`Error joining community room ${roomId}: ${err.message}`);
    }
  });

  socket.on("leave_community", (roomId) => {
    if (roomId) {
      socket.leave(`community:${roomId}`);
    }
  });

  socket.on("message_delivered", (data = {}) => {
    if (!authenticatedUid || !data?.senderId) return;
    io.to(String(data.senderId)).emit("message_delivered", {
      messageId: data.messageId,
      chatId: data.chatId,
      receiverId: authenticatedUid,
      deliveredAt: new Date().toISOString(),
    });
  });

  socket.on("typing", (data = {}) => {
    if (!authenticatedUid || !data || typeof data !== "object") return;
    const { receiverId, roomId, senderName } = data;
    if (typeof receiverId === "string" && receiverId.trim()) {
      io.to(receiverId.trim()).emit("typing", {
        senderId: authenticatedUid,
        senderName: typeof senderName === "string" ? senderName : undefined,
        receiverId: receiverId.trim(),
        isTyping: true,
      });
    } else if (typeof roomId === "string" && roomId.trim()) {
      socket.to(`community:${roomId.trim()}`).emit("typing", {
        senderId: authenticatedUid,
        senderName: typeof senderName === "string" ? senderName : undefined,
        roomId: roomId.trim(),
        isTyping: true,
      });
    }
  });

  socket.on("stop_typing", (data = {}) => {
    if (!authenticatedUid || !data || typeof data !== "object") return;
    const { receiverId, roomId } = data;
    if (typeof receiverId === "string" && receiverId.trim()) {
      io.to(receiverId.trim()).emit("stop_typing", {
        senderId: authenticatedUid,
        receiverId: receiverId.trim(),
        isTyping: false,
      });
    } else if (typeof roomId === "string" && roomId.trim()) {
      socket.to(`community:${roomId.trim()}`).emit("stop_typing", {
        senderId: authenticatedUid,
        roomId: roomId.trim(),
        isTyping: false,
      });
    }
  });

  socket.on("disconnect", () => {
    logger.info(`Socket disconnected: ${socket.id}`);
    if (authenticatedUid && userSockets.has(authenticatedUid)) {
      const set = userSockets.get(authenticatedUid);
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(authenticatedUid);
        setUserPresenceInDb(authenticatedUid, false);
        socket.broadcast.emit("user_offline", {
          userId: authenticatedUid,
          lastSeen: new Date().toISOString(),
        });
      }
    }
  });
});

app.set("io", io);
app.set("userSockets", userSockets);

app.get("/", (req, res) => {
  res.send("College Zone API is running...");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/users", apiLimiter, userRoutes);
app.use("/api/messages", apiLimiter, messageRoutes);
app.use("/api/events", apiLimiter, eventRoutes);
app.use("/api/ai", express.json({ limit: "15mb" }), apiLimiter, aiRoutes);
app.use("/api/colleges", apiLimiter, collegeRoutes);
app.use("/api/profile", apiLimiter, profileRoutes);
app.use("/api/notifications", apiLimiter, notificationRoutes);
app.use("/api/communities", apiLimiter, communityRoutes);
app.use("/api/connections", apiLimiter, connectionRoutes);
app.use("/api/stats", apiLimiter, statsRoutes);

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== "test") {
  server.listen(PORT, () => {
    logger.info(`Server running in ${process.env.NODE_ENV || "development"} mode on port ${PORT}`);
  });
}

export { app, server };
export default server;
