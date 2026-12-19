import { useEffect, useState, useCallback, useRef } from "react";
import { getSocket, initiateSocketConnection } from "@/utils/socket";
import { useQueryClient } from "@tanstack/react-query";
import { QUERY_KEYS } from "@/hooks/useAppData";

export const useSocketPresence = (user, { activePeerId = "", activeRoomId = "", mutedChats = new Set() } = {}) => {
  const queryClient = useQueryClient();
  const [onlineUsers, setOnlineUsers] = useState(() => new Set());
  const [lastSeenMap, setLastSeenMap] = useState({});
  const activePeerRef = useRef(activePeerId);
  const activeRoomRef = useRef(activeRoomId);
  const mutedRef = useRef(mutedChats);

  useEffect(() => {
    activePeerRef.current = activePeerId;
    activeRoomRef.current = activeRoomId;
    mutedRef.current = mutedChats;
  }, [activePeerId, activeRoomId, mutedChats]);

  useEffect(() => {
    const uid = user?.uid || user?._id;
    if (!uid) return undefined;

    const socket = getSocket() || initiateSocketConnection(uid);
    if (!socket) return undefined;

    const onSnapshot = (data = {}) => {
      if (Array.isArray(data.onlineUserIds)) {
        setOnlineUsers(new Set(data.onlineUserIds.map(String)));
      }
    };

    const onOnline = (data = {}) => {
      if (!data.userId) return;
      setOnlineUsers((prev) => {
        const next = new Set(prev);
        next.add(String(data.userId));
        return next;
      });
    };

    const onOffline = (data = {}) => {
      if (!data.userId) return;
      const id = String(data.userId);
      setOnlineUsers((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      if (data.lastSeen) {
        setLastSeenMap((prev) => ({ ...prev, [id]: data.lastSeen }));
      }
    };

    const onNotification = (notif) => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications });
      if (!notif) return;

      const senderId = notif.metadata?.senderId || "";
      const isViewingSender = senderId && activePeerRef.current === senderId && document.visibilityState === "visible";
      const isMuted = senderId && mutedRef.current?.has?.(`personal:${senderId}`);

      if (
        !isViewingSender &&
        !isMuted &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        document.visibilityState !== "visible"
      ) {
        try {
          new Notification(notif.title || "ClgJone", {
            body: notif.body || "You have a new notification",
            icon: "/Logo.png",
          });
        } catch {
          // ignore browser notification errors
        }
      }
    };

    socket.on("presence_snapshot", onSnapshot);
    socket.on("user_online", onOnline);
    socket.on("user_offline", onOffline);
    socket.on("notification", onNotification);
    socket.emit("get_presence");

    return () => {
      socket.off("presence_snapshot", onSnapshot);
      socket.off("user_online", onOnline);
      socket.off("user_offline", onOffline);
      socket.off("notification", onNotification);
    };
  }, [user, queryClient]);

  const isUserOnline = useCallback((uid) => onlineUsers.has(String(uid || "")), [onlineUsers]);
  const getLastSeen = useCallback((uid) => lastSeenMap[String(uid || "")] || null, [lastSeenMap]);

  return { onlineUsers, isUserOnline, getLastSeen };
};
