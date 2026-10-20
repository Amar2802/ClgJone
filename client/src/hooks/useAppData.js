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

// 8. Connection Status Mutation with Invalidation
export const useConnectionMutation = () => {
  const queryClient = useQueryClient();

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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications });
    },
  });
};
