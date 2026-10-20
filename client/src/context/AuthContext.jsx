import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/services/api";
import { initiateSocketConnection, disconnectSocket } from "@/utils/socket";
import { isTokenExpired } from "@/utils/token";

const AuthContext = createContext({
  user: null,
  loading: true,
  signIn: () => {},
  signUp: () => {},
  signOut: () => {},
  updateUser: () => {},
  refreshUser: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const token = localStorage.getItem("token");
      if (!token || isTokenExpired(token)) {
        if (token) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
        }
        return null;
      }
      const cached = localStorage.getItem("user");
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(() => {
    try {
      const token = localStorage.getItem("token");
      // If there is a valid unexpired token, remain in loading state until verified
      return Boolean(token && !isTokenExpired(token));
    } catch {
      return false;
    }
  });

  const fetchCurrentUser = async () => {
    const token = localStorage.getItem("token");

    // If there is no token or the token is already expired, clean up immediately
    if (!token || isTokenExpired(token)) {
      if (token) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
      }
      setUser(null);
      setLoading(false);
      return null;
    }

    try {
      const userData = await api.get("/api/users/me");

      // Verify that this response corresponds to the active session token
      if (localStorage.getItem("token") === token) {
        setUser(userData);
        localStorage.setItem("user", JSON.stringify(userData));
        if (userData?._id) {
          initiateSocketConnection(userData._id);
        }
      }
      return userData;
    } catch (error) {
      console.error("Failed to fetch current user:", error);

      // Only act if the token we checked is still the active one
      if (localStorage.getItem("token") === token) {
        // Clear authentication ONLY when the server confirms session is invalid or expired
        if (error.status === 401 || error.status === 403) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setUser(null);
          disconnectSocket();
        } else {
          // Temporary network errors, server outages (e.g. Render spin-up 502/503), or 500s:
          // Preserve the stored token and cached user session so users are not logged out
          const cached = localStorage.getItem("user");
          if (cached) {
            try {
              const cachedUserData = JSON.parse(cached);
              setUser(cachedUserData);
              if (cachedUserData?._id) {
                initiateSocketConnection(cachedUserData._id);
              }
            } catch {
              // ignore json parse error
            }
          }
        }
      }
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCurrentUser();

    // Listen for confirmed unauthorized events from api.js
    const handleUnauthorized = () => {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      setUser(null);
      disconnectSocket();
      setLoading(false);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("auth:unauthorized", handleUnauthorized);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("auth:unauthorized", handleUnauthorized);
      }
      disconnectSocket();
    };
  }, []);

  const signIn = (token, userData) => {
    localStorage.setItem("token", token);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    }
    setUser(userData);
    if (userData?._id) {
      initiateSocketConnection(userData._id);
    }
    setLoading(false);
  };

  const signUp = (token, userData) => {
    localStorage.setItem("token", token);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    }
    setUser(userData);
    if (userData?._id) {
      initiateSocketConnection(userData._id);
    }
    setLoading(false);
  };

  const signOut = () => {
    api.post("/api/auth/logout").catch(() => {});
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    disconnectSocket();
    setLoading(false);
  };

  const updateUser = (updatedUser) => {
    setUser((prev) => {
      const merged = prev ? { ...prev, ...updatedUser } : updatedUser;
      if (merged) {
        localStorage.setItem("user", JSON.stringify(merged));
      } else {
        localStorage.removeItem("user");
      }
      return merged;
    });
  };

  const refreshUser = async () => {
    return await fetchCurrentUser();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        signUp,
        signOut,
        updateUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
