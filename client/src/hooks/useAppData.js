import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";

export const QUERY_KEYS = {
  users: ["users"],
  connections: ["connections"],
  savedProfiles: ["savedProfiles"],
  notifications: ["notifications"],
  events: ["events"],
  communities: ["communities"],
  stats: ["stats"],
};

// 1. All Users (Student Candidates)
export const useUsersQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.users,
    queryFn: () => api.get("/api/users"),
    enabled: Boolean(user),
    staleTime: 2 * 60 * 1000, // 2 minutes fresh in cache
    gcTime: 10 * 60 * 1000,
    ...options,
  });
};

// 2. Connections Categorized
export const useConnectionsQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.connections,
    queryFn: () => api.get("/api/connections"),
    enabled: Boolean(user),
    staleTime: 60 * 1000, // 1 minute fresh
    gcTime: 10 * 60 * 1000,
    placeholderData: { accepted: [], pendingIncoming: [], pendingOutgoing: [] },
    ...options,
  });
};

// 3. Saved Profiles (Bookmark IDs)
export const useSavedProfilesQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.savedProfiles,
    queryFn: async () => {
      const data = await api.get("/api/users/saved");
      return (data || []).map((p) => (typeof p === "object" ? p._id : p));
    },
    enabled: Boolean(user),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: [],
    ...options,
  });
};

// 4. Notifications
export const useNotificationsQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.notifications,
    queryFn: () => api.get("/api/notifications"),
    enabled: Boolean(user),
    staleTime: 30 * 1000, // 30 seconds fresh
    gcTime: 10 * 60 * 1000,
    placeholderData: { notifications: [], unreadCount: 0 },
    ...options,
  });
};

// 5. College Events
export const useEventsQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.events,
    queryFn: () => api.get("/api/events"),
    enabled: Boolean(user),
    staleTime: 5 * 60 * 1000, // 5 minutes fresh
    gcTime: 15 * 60 * 1000,
    placeholderData: [],
    ...options,
  });
};

// 6. Communities
export const useCommunitiesQuery = (options = {}) => {
  const { user } = useAuth();
  return useQuery({
    queryKey: QUERY_KEYS.communities,
    queryFn: async () => {
      const res = await api.get("/api/communities");
      return res.communities || [];
    },
    enabled: Boolean(user),
    staleTime: 3 * 60 * 1000, // 3 minutes fresh
    gcTime: 15 * 60 * 1000,
    placeholderData: [],
    ...options,
  });
};

// 7. Optimistic Toggle Bookmark Mutation
export const useToggleSaveMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (targetUserId) => api.post(`/api/users/${targetUserId}/save`),
    onMutate: async (targetUserId) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.savedProfiles });
      const previousSaved = queryClient.getQueryData(QUERY_KEYS.savedProfiles) || [];

      const isAlreadySaved = previousSaved.includes(targetUserId);
      const nextSaved = isAlreadySaved
        ? previousSaved.filter((id) => id !== targetUserId)
        : [...previousSaved, targetUserId];

      queryClient.setQueryData(QUERY_KEYS.savedProfiles, nextSaved);
      return { previousSaved, targetUserId };
    },
    onError: (err, targetUserId, context) => {
      if (context?.previousSaved) {
        queryClient.setQueryData(QUERY_KEYS.savedProfiles, context.previousSaved);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.savedProfiles });
    },
  });
};

// 8. Public Platform Stats
export const useStatsQuery = (options = {}) => {
  return useQuery({
    queryKey: QUERY_KEYS.stats,
    queryFn: () => api.get("/api/stats"),
    staleTime: 60 * 1000,
    gcTime: 10 * 60 * 1000,
    ...options,
  });
};

// 9. Connection Status Mutation with Full Optimistic Updates
export const useConnectionMutation = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ action, targetUserId, connectionId, status }) => {
      if (action === "request") {
        return api.post("/api/connections/request", { recipientId: targetUserId });
      } else if (action === "update") {
        return api.patch(`/api/connections/${connectionId}`, { status });
      } else if (action === "cancel") {
        return api.delete(`/api/connections/${connectionId}`);
      }
      throw new Error(`Unsupported action: ${action}`);
    },
    onMutate: async ({ action, targetUserId, connectionId, status }) => {
      await queryClient.cancelQueries({ queryKey: QUERY_KEYS.connections });
      const previousConnections = queryClient.getQueryData(QUERY_KEYS.connections) || {
        accepted: [],
        pendingIncoming: [],
        pendingOutgoing: [],
        connections: [],
      };

      queryClient.setQueryData(QUERY_KEYS.connections, (old = previousConnections) => {
        const next = {
          ...old,
          accepted: [...(old.accepted || [])],
          pendingIncoming: [...(old.pendingIncoming || [])],
          pendingOutgoing: [...(old.pendingOutgoing || [])],
          connections: [...(old.connections || [])],
        };

        const targetIdStr = targetUserId?.toString();
        const connIdStr = connectionId?.toString();

        if (action === "request" && targetIdStr) {
          const tempConn = {
            _id: `temp-${Date.now()}`,
            requester: { _id: user?._id || "me", name: user?.name || "Me" },
            recipient: { _id: targetIdStr },
            status: "pending",
            isOptimistic: true,
          };
          next.pendingOutgoing = [tempConn, ...next.pendingOutgoing];
          next.connections = [tempConn, ...next.connections];
        } else if (action === "update" && connIdStr) {
          const matchIndex = next.pendingIncoming.findIndex(
            (c) => (c._id || c.id)?.toString() === connIdStr
          );
          if (matchIndex !== -1) {
            const item = next.pendingIncoming[matchIndex];
            next.pendingIncoming = next.pendingIncoming.filter((_, idx) => idx !== matchIndex);
            if (status === "accepted") {
              const acceptedItem = { ...item, status: "accepted" };
              next.accepted = [acceptedItem, ...next.accepted];
              next.connections = next.connections.map((c) =>
                (c._id || c.id)?.toString() === connIdStr ? acceptedItem : c
              );
            } else {
              next.connections = next.connections.filter(
                (c) => (c._id || c.id)?.toString() !== connIdStr
              );
            }
          }
        } else if (action === "cancel" && connIdStr) {
          next.pendingOutgoing = next.pendingOutgoing.filter(
            (c) => (c._id || c.id)?.toString() !== connIdStr
          );
          next.connections = next.connections.filter(
            (c) => (c._id || c.id)?.toString() !== connIdStr
          );
        }

        return next;
      });

      return { previousConnections };
    },
    onError: (err, variables, context) => {
      if (context?.previousConnections) {
        queryClient.setQueryData(QUERY_KEYS.connections, context.previousConnections);
      }
    },
    onSuccess: (data, variables) => {
      if (variables.action === "request" && data?._id) {
        queryClient.setQueryData(QUERY_KEYS.connections, (old) => {
          if (!old) return old;
          const replaceTemp = (list = []) =>
            list.map((c) =>
              c.isOptimistic &&
              (c.recipient?._id || c.recipient)?.toString() === variables.targetUserId?.toString()
                ? { ...data, isOptimistic: false }
                : c
            );
          return {
            ...old,
            connections: replaceTemp(old.connections),
            pendingOutgoing: replaceTemp(old.pendingOutgoing),
          };
        });
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications });
    },
  });
};
