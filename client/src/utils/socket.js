import { io } from "socket.io-client";
import { auth } from "@/config/firebase";

const SOCKET_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
let socket = null;
let currentUserId = null;
let forceRefreshNextAuth = false;

const getSocketToken = async () => {
  if (auth?.currentUser) {
    try {
      const force = forceRefreshNextAuth;
      forceRefreshNextAuth = false;
      const token = await auth.currentUser.getIdToken(force);
      if (token) {
        localStorage.setItem("token", token);
        return token;
      }
    } catch {
      // Fall back to localStorage token
    }
  }
  return localStorage.getItem("token") || "";
};

export const initiateSocketConnection = (userId) => {
  currentUserId = userId;
  if (socket) {
    if (socket.connected && userId) {
      socket.emit("setup", userId);
    } else if (!socket.connected && userId) {
      socket.connect();
    }
    return socket;
  }
  socket = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 15000,
    auth: async (cb) => {
      const token = await getSocketToken();
      cb({ token });
    },
  });

  socket.on("connect", () => {
    forceRefreshNextAuth = false;
    if (currentUserId) {
      socket.emit("setup", currentUserId);
    }
  });

  socket.on("connect_error", (err) => {
    if (err?.message && /token|auth/i.test(err.message)) {
      forceRefreshNextAuth = true;
    }
  });

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  currentUserId = null;
  forceRefreshNextAuth = false;
};

export const getSocket = () => socket;
