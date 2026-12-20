import { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  getRedirectResult,
} from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/config/firebase";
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
    if (isFirebaseConfigured && auth) {
      return true;
    }
    try {
      const token = localStorage.getItem("token");
      return Boolean(token && !isTokenExpired(token));
    } catch {
      return false;
    }
  });

  const syncUserFromToken = useCallback(async (token, retried = false) => {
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

      if (localStorage.getItem("token") === token) {
        setUser(userData);
        localStorage.setItem("user", JSON.stringify(userData));
        const userId = userData?.uid || userData?._id;
        if (userId) {
          initiateSocketConnection(userId);
        }
      }
      return userData;
    } catch (error) {
      console.error("Failed to fetch current user:", error);

      if (localStorage.getItem("token") === token) {
        if (error.status === 401 && !retried && auth?.currentUser) {
          // Firebase still has the user signed in: get a brand-new pass and try once more
          // before deciding the login is really gone.
          try {
            const fresh = await auth.currentUser.getIdToken(true);
            localStorage.setItem("token", fresh);
            return await syncUserFromToken(fresh, true);
          } catch {
            // Could not renew (offline?) - keep the saved session instead of logging out
            const cached = localStorage.getItem("user");
            if (cached) {
              try { setUser(JSON.parse(cached)); } catch { /* ignore */ }
            }
            return null;
          }
        } else if (error.status === 401 || error.status === 403) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setUser(null);
          disconnectSocket();
        } else if (error.status === 404 && auth?.currentUser) {
          try {
            const sessionData = await api.post("/api/auth/session", {
              name: auth.currentUser.displayName || "",
              photoURL: auth.currentUser.photoURL || "",
            });
            setUser(sessionData);
            localStorage.setItem("user", JSON.stringify(sessionData));
            const userId = sessionData?.uid || sessionData?._id;
            if (userId) {
              initiateSocketConnection(userId);
            }
            return sessionData;
          } catch (sessionErr) {
            console.error("Failed to initialize user session:", sessionErr);
          }
        } else {
          const cached = localStorage.getItem("user");
          if (cached) {
            try {
              const cachedUserData = JSON.parse(cached);
              setUser(cachedUserData);
              const userId = cachedUserData?.uid || cachedUserData?._id;
              if (userId) {
                initiateSocketConnection(userId);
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
  }, []);

  const fetchCurrentUser = useCallback(async () => {
    if (auth?.currentUser) {
      try {
        const freshToken = await auth.currentUser.getIdToken();
        if (freshToken) {
          localStorage.setItem("token", freshToken);
          return await syncUserFromToken(freshToken);
        }
      } catch {
        // fallback to stored token
      }
    }
    const token = localStorage.getItem("token");
    return await syncUserFromToken(token);
  }, [syncUserFromToken]);

  useEffect(() => {
    let unsubscribe = () => {};

    if (isFirebaseConfigured && auth) {
      getRedirectResult(auth).catch((err) => {
        if (err?.code !== "auth/operation-not-supported-in-this-environment") {
          console.error("Google redirect result error:", err);
        }
      });

      unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
          try {
            const idToken = await firebaseUser.getIdToken();
            localStorage.setItem("token", idToken);
            await syncUserFromToken(idToken);
          } catch (err) {
            console.error("Firebase auth state sync error:", err);
            setLoading(false);
          }
        } else {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setUser(null);
          disconnectSocket();
          setLoading(false);
        }
      });
    } else {
      fetchCurrentUser();
    }

    const handleUnauthorized = async () => {
      if (auth?.currentUser) {
        try {
          const refreshed = await auth.currentUser.getIdToken(true);
          if (refreshed) {
            localStorage.setItem("token", refreshed);
            await syncUserFromToken(refreshed);
            return;
          }
        } catch {
          // Renewing failed (usually no internet). Firebase still has the user
          // signed in, so keep them logged in rather than wiping the session.
          return;
        }
      }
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
      unsubscribe();
      if (typeof window !== "undefined") {
        window.removeEventListener("auth:unauthorized", handleUnauthorized);
      }
      disconnectSocket();
    };
  }, [fetchCurrentUser, syncUserFromToken]);

  const persistAuthSession = useCallback((token, userData) => {
    localStorage.setItem("token", token);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    }
    setUser(userData);
    const userId = userData?.uid || userData?._id;
    if (userId) {
      initiateSocketConnection(userId);
    }
    setLoading(false);
  }, []);

  const clearAuthSession = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    disconnectSocket();
    setLoading(false);
  }, []);

  const signIn = persistAuthSession;
  const signUp = persistAuthSession;

  const signOut = useCallback(() => {
    if (auth) {
      firebaseSignOut(auth).catch(() => {});
    }
    api.post("/api/auth/logout").catch(() => {});
    clearAuthSession();
  }, [clearAuthSession]);

  const updateUser = useCallback((updatedUser) => {
    setUser((prev) => {
      const merged = prev ? { ...prev, ...updatedUser } : updatedUser;
      if (merged) {
        localStorage.setItem("user", JSON.stringify(merged));
      } else {
        localStorage.removeItem("user");
      }
      return merged;
    });
  }, []);

  const refreshUser = useCallback(async () => {
    return await fetchCurrentUser();
  }, [fetchCurrentUser]);

  const contextValue = useMemo(
    () => ({
      user,
      loading,
      signIn,
      signUp,
      signOut,
      updateUser,
      refreshUser,
    }),
    [user, loading, signIn, signUp, signOut, updateUser, refreshUser]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};
