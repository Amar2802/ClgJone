import { io } from "socket.io-client";
import { auth } from "@/config/firebase";

const SOCKET_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
let socket = null;
let currentUserId = null;

const getSocketToken = async () => {
  if (auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) return token;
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
    }
    return socket;
  }
  socket = io(SOCKET_URL, {
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
    auth: async (cb) => {
      const token = await getSocketToken();
      cb({ token });
    },
  });

  socket.on("connect", () => {
    if (currentUserId) {
      socket.emit("setup", currentUserId);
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
};

export const getSocket = () => socket;
