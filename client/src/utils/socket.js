import { io } from "socket.io-client";

const SOCKET_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
let socket = null;
let currentUserId = null;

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
