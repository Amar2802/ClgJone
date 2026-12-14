import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import {
  onAuthStateChanged,
  onIdTokenChanged,
  signOut as firebaseSignOut,
  getRedirectResult,
} from "firebase/auth";
import { auth, isFirebaseConfigured, persistenceReady } from "@/config/firebase";
import { api, refreshAuthToken, isPermanentAuthError } from "@/services/api";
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
  const syncSeqRef = useRef(0);
  const queryClient = useContext(QueryClientContext);

  const [user, setUser] = useState(() => {
    try {
      const token = localStorage.getItem("token");
      if (!isFirebaseConfigured || !auth) {
        if (!token || isTokenExpired(token)) {
          if (token) {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
          }
          return null;
        }
      } else if (!token) {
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

  const clearStoredSession = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    queryClient?.clear();
    disconnectSocket();
  }, [queryClient]);

  const restoreCachedUser = useCallback(() => {
    const cached = localStorage.getItem("user");
    if (!cached) return null;
    try {
      const cachedUserData = JSON.parse(cached);
      setUser(cachedUserData);
      const userId = cachedUserData?.uid || cachedUserData?._id;
      if (userId) {
        initiateSocketConnection(userId);
      }
      return cachedUserData;
    } catch {
      return null;
    }
  }, []);

  const syncUserFromToken = useCallback(async (token) => {
    if (!token || ((!isFirebaseConfigured || !auth) && isTokenExpired(token))) {
      if (token) {
        localStorage.removeItem("token");
        localStorage.removeItem("user");
      }
      setUser(null);
      setLoading(false);
      return null;
    }

    const seq = ++syncSeqRef.current;

    try {
      const userData = await api.get("/api/users/me");

      if (syncSeqRef.current === seq) {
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

      if (syncSeqRef.current !== seq) {
        return null;
      }

      if (error.status === 401) {
        clearStoredSession();
      } else if (error.status === 403) {
        if (error.message?.toLowerCase().includes("disabled")) {
          clearStoredSession();
        } else {
          restoreCachedUser();
        }
      } else if (error.status === 404 && auth?.currentUser) {
        try {
          const sessionData = await api.post("/api/auth/session", {
            name: auth.currentUser.displayName || "",
            photoURL: auth.currentUser.photoURL || "",
          });
          if (syncSeqRef.current === seq) {
            setUser(sessionData);
            localStorage.setItem("user", JSON.stringify(sessionData));
            const userId = sessionData?.uid || sessionData?._id;
            if (userId) {
              initiateSocketConnection(userId);
            }
          }
          return sessionData;
        } catch (sessionErr) {
          console.error("Failed to initialize user session:", sessionErr);
          restoreCachedUser();
        }
      } else {
        restoreCachedUser();
      }
      return null;
    } finally {
      if (syncSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [clearStoredSession, restoreCachedUser]);

  const fetchCurrentUser = useCallback(async () => {
    if (auth?.currentUser) {
      try {
        const freshToken = await auth.currentUser.getIdToken();
        if (freshToken) {
          localStorage.setItem("token", freshToken);
          return await syncUserFromToken(freshToken);
        }
      } catch (err) {
        if (!isPermanentAuthError(err)) {
          restoreCachedUser();
          setLoading(false);
          return null;
        }
      }
    }
    const token = localStorage.getItem("token");
    return await syncUserFromToken(token);
  }, [syncUserFromToken, restoreCachedUser]);

  useEffect(() => {
    let active = true;
    let unsubscribeAuth = () => {};
    let unsubscribeToken = () => {};

    if (isFirebaseConfigured && auth) {
      persistenceReady.then(() => {
        if (!active) return;

        getRedirectResult(auth).catch((err) => {
          if (err?.code !== "auth/operation-not-supported-in-this-environment") {
            console.error("Google redirect result error:", err);
          }
        });

        unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
          if (!active) return;
          if (firebaseUser) {
            try {
              const idToken = await firebaseUser.getIdToken();
              localStorage.setItem("token", idToken);
              await syncUserFromToken(idToken);
            } catch (err) {
              console.error("Firebase auth state sync error:", err);
              if (isPermanentAuthError(err)) {
                clearStoredSession();
              } else {
                restoreCachedUser();
              }
              setLoading(false);
            }
          } else {
            syncSeqRef.current += 1;
            clearStoredSession();
            setLoading(false);
          }
        });

        unsubscribeToken = onIdTokenChanged(auth, async (firebaseUser) => {
          if (!active || !firebaseUser) return;
          try {
            const idToken = await firebaseUser.getIdToken();
            if (idToken) {
              localStorage.setItem("token", idToken);
            }
          } catch {
            // Keep existing token on transient refresh error
          }
        });
      });
    } else {
      fetchCurrentUser();
    }

    const handleUnauthorized = async (event) => {
      if (!event?.detail?.alreadyRetried && auth?.currentUser) {
        try {
          const refreshed = await refreshAuthToken();
          if (refreshed) {
            await syncUserFromToken(refreshed);
            return;
          }
        } catch (err) {
          if (!isPermanentAuthError(err)) {
            setLoading(false);
            return;
          }
        }
      }
      syncSeqRef.current += 1;
      clearStoredSession();
      setLoading(false);
    };

    const handleStorageChange = (e) => {
      if (e.key === "token") {
        if (!e.newValue) {
          syncSeqRef.current += 1;
          setUser(null);
          disconnectSocket();
          setLoading(false);
        } else if (e.newValue !== e.oldValue) {
          fetchCurrentUser();
        }
      } else if (e.key === "user" && e.newValue) {
        try {
          setUser(JSON.parse(e.newValue));
        } catch {
          // ignore malformed storage
        }
      }
    };

    if (typeof window !== "undefined") {
      window.addEventListener("auth:unauthorized", handleUnauthorized);
      window.addEventListener("storage", handleStorageChange);
    }

    return () => {
      active = false;
      unsubscribeAuth();
      unsubscribeToken();
      if (typeof window !== "undefined") {
        window.removeEventListener("auth:unauthorized", handleUnauthorized);
        window.removeEventListener("storage", handleStorageChange);
      }
      disconnectSocket();
    };
  }, [fetchCurrentUser, syncUserFromToken, clearStoredSession, restoreCachedUser]);

  const persistAuthSession = useCallback((token, userData) => {
    syncSeqRef.current += 1;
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
    syncSeqRef.current += 1;
    clearStoredSession();
    setLoading(false);
  }, [clearStoredSession]);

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
