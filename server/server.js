import "./utils/config.js";
// Restarting node server for database validation
import express from "express";
import http from "http";
import { Server } from "socket.io";
import cors from "cors";
import helmet from "helmet";
import connectDB from "./utils/db.js";
import logger from "./utils/logger.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { authLimiter, apiLimiter } from "./middleware/rateLimiter.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import messageRoutes from "./routes/messages.js";
import eventRoutes from "./routes/events.js";
import profileRoutes from "./routes/profile.js";
import notificationRoutes from "./routes/notifications.js";
import communityRoutes from "./routes/community.js";
import connectionRoutes from "./routes/connections.js";
import statsRoutes from "./routes/stats.js";


// Connect to MongoDB database
connectDB();

const app = express();
const server = http.createServer(app);

// Security Headers middleware
app.use(helmet());

// CORS configuration
const rawOrigins = [
  process.env.CLIENT_URL,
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

app.use(express.json({ limit: "25mb" }));

// Socket.io integration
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

const userSockets = {};

io.on("connection", (socket) => {
  logger.info(`Socket connected: ${socket.id}`);

  socket.on("setup", (userId) => {
    socket.join(userId);
    userSockets[userId] = socket.id;
    logger.info(`User ${userId} joined room and mapped to socket ${socket.id}`);
    socket.emit("connected");
  });

  socket.on("join_community", (roomId) => {
    if (roomId) {
      socket.join(`community:${roomId}`);
      logger.info(`Socket ${socket.id} joined community room ${roomId}`);
    }
  });

  socket.on("leave_community", (roomId) => {
    if (roomId) {
      socket.leave(`community:${roomId}`);
      logger.info(`Socket ${socket.id} left community room ${roomId}`);
    }
  });

  socket.on("typing", (data = {}) => {
    const { senderId, receiverId, roomId } = data;
    if (receiverId) {
      io.to(receiverId.toString()).emit("typing", { senderId, receiverId, isTyping: true });
    } else if (roomId) {
      socket.to(`community:${roomId}`).emit("typing", { senderId, roomId, isTyping: true });
    }
  });

  socket.on("stop_typing", (data = {}) => {
    const { senderId, receiverId, roomId } = data;
    if (receiverId) {
      io.to(receiverId.toString()).emit("stop_typing", { senderId, receiverId, isTyping: false });
    } else if (roomId) {
      socket.to(`community:${roomId}`).emit("stop_typing", { senderId, roomId, isTyping: false });
    }
  });

  socket.on("disconnect", () => {
    logger.info(`Socket disconnected: ${socket.id}`);
    Object.keys(userSockets).forEach((userId) => {
      if (userSockets[userId] === socket.id) {
        delete userSockets[userId];
        logger.info(`Removed socket mapping for user ${userId}`);
      }
    });
  });
});

app.set("io", io);
app.set("userSockets", userSockets);

// Root default route
app.get("/", (req, res) => {
  res.send("College Zone API is running...");
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// API Routes with rate limiters
app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/users", apiLimiter, userRoutes);
app.use("/api/messages", apiLimiter, messageRoutes);
app.use("/api/events", apiLimiter, eventRoutes);
app.use("/api/profile", apiLimiter, profileRoutes);
app.use("/api/notifications", apiLimiter, notificationRoutes);
app.use("/api/communities", apiLimiter, communityRoutes);
app.use("/api/connections", apiLimiter, connectionRoutes);
app.use("/api/stats", apiLimiter, statsRoutes);

// Error Handling Middlewares
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV !== "test") {
  server.listen(PORT, () => {
    logger.info(`Server running in ${process.env.NODE_ENV || "development"} mode on port ${PORT}`);
  });
}

// Export server for integration testing
export { app, server };
export default server;
