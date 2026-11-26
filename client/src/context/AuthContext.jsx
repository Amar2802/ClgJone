import { createContext, useContext, useEffect, useState, useRef } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";
import { auth, googleProvider } from "@/firebase";
import { api } from "@/services/api";
import { initiateSocketConnection, disconnectSocket } from "@/utils/socket";
import { isTokenExpired } from "@/utils/token";
import {
  getUserDocument,
  setUserDocument,
  updateUserDocument,
  subscribeToUser,
} from "@/services/firestore/users";
import { syncRoommateProfile } from "@/services/firestore/roommates";

const AuthContext = createContext({
  user: null,
  loading: true,
  signIn: () => {},
  signUp: () => {},
  signOut: () => {},
  updateUser: () => {},
  refreshUser: async () => {},
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  sendPasswordReset: async () => {},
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
      return Boolean(token && !isTokenExpired(token));
    } catch {
      return false;
    }
  });

  const userUnsubRef = useRef(null);

  const fetchCurrentUser = async () => {
    const token = localStorage.getItem("token");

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
        if (userData?._id || userData?.uid) {
          initiateSocketConnection(userData._id || userData.uid);
        }
      }
      return userData;
    } catch (error) {
      console.error("Failed to fetch current user:", error);
      if (localStorage.getItem("token") === token) {
        if (error.status === 401 || error.status === 403) {
          localStorage.removeItem("token");
          localStorage.removeItem("user");
          setUser(null);
          disconnectSocket();
        } else {
          const cached = localStorage.getItem("user");
          if (cached) {
            try {
              const cachedUserData = JSON.parse(cached);
              setUser(cachedUserData);
              if (cachedUserData?._id || cachedUserData?.uid) {
                initiateSocketConnection(cachedUserData._id || cachedUserData.uid);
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

  const syncUserFromFirebase = async (fbUser) => {
    if (!fbUser) return null;

    try {
      const idToken = await fbUser.getIdToken();
      localStorage.setItem("token", idToken);

      let firestoreUser = await getUserDocument(fbUser.uid);
      if (!firestoreUser) {
        const initialData = {
          uid: fbUser.uid,
          email: fbUser.email || "",
          name: fbUser.displayName || (fbUser.email ? fbUser.email.split("@")[0] : "Student"),
          avatarUrl: fbUser.photoURL || "",
          profileCompleted: false,
          isActive: true,
        };
        firestoreUser = await setUserDocument(fbUser.uid, initialData, true);
      }

      setUser(firestoreUser);
      localStorage.setItem("user", JSON.stringify(firestoreUser));
      initiateSocketConnection(firestoreUser.uid || firestoreUser._id);

      if (userUnsubRef.current) {
        userUnsubRef.current();
      }
      userUnsubRef.current = subscribeToUser(fbUser.uid, (updatedProfile) => {
        if (updatedProfile) {
          setUser(updatedProfile);
          localStorage.setItem("user", JSON.stringify(updatedProfile));
        }
      });

      return firestoreUser;
    } catch (err) {
      console.warn("[AuthContext] Firebase sync fallback:", err.message);
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCurrentUser();

    // Firebase Auth listener
    let unsubscribeAuth = () => {};
    if (auth && typeof onAuthStateChanged === "function") {
      try {
        unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
          if (fbUser) {
            await syncUserFromFirebase(fbUser);
          }
        });
      } catch (e) {
        // Safe in test environments
      }
    }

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
      unsubscribeAuth();
      if (userUnsubRef.current) {
        userUnsubRef.current();
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("auth:unauthorized", handleUnauthorized);
      }
      disconnectSocket();
    };
  }, []);

  const refreshUser = async () => {
    if (auth?.currentUser) {
      return syncUserFromFirebase(auth.currentUser);
    }
    return fetchCurrentUser();
  };

  const signIn = (token, userData) => {
    localStorage.setItem("token", token);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    }
    setUser(userData);
    if (userData?._id || userData?.uid) {
      initiateSocketConnection(userData._id || userData.uid);
    }
    setLoading(false);

    // If string credentials passed, support Firebase direct
    if (typeof token === "string" && typeof userData === "string") {
      signInWithEmailAndPassword(auth, token, userData)
        .then((cred) => syncUserFromFirebase(cred.user))
        .catch(() => {});
    }
    return userData;
  };

  const signUp = (token, userData, name) => {
    localStorage.setItem("token", token);
    if (userData) {
      localStorage.setItem("user", JSON.stringify(userData));
    }
    setUser(userData);
    if (userData?._id || userData?.uid) {
      initiateSocketConnection(userData._id || userData.uid);
    }
    setLoading(false);

    if (typeof token === "string" && typeof userData === "string") {
      createUserWithEmailAndPassword(auth, token, userData)
        .then(async (cred) => {
          if (name) {
            await updateProfile(cred.user, { displayName: name });
          }
          return syncUserFromFirebase(cred.user);
        })
        .catch(() => {});
    }
    return userData;
  };

  // Firebase Auth sign-in = the SAME account (same uid) the mobile app uses,
  // so the user's existing profile, chats and connections load on the website.
  const signInWithGoogle = async () => {
    const userCredential = await signInWithPopup(auth, googleProvider);
    return syncUserFromFirebase(userCredential.user);
  };

  const signInWithEmail = async (email, password) => {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return syncUserFromFirebase(userCredential.user);
  };

  const sendPasswordReset = async (email) => {
    if (!email) throw new Error("Email is required for password reset");
    await sendPasswordResetEmail(auth, email);
  };

  const signOut = () => {
    // Clear synchronous session instantly
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    disconnectSocket();
    setLoading(false);

    if (userUnsubRef.current) {
      userUnsubRef.current();
      userUnsubRef.current = null;
    }

    try {
      api.post("/api/auth/logout").catch(() => {});
      if (auth) {
        firebaseSignOut(auth).catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  const updateUser = (updatedData) => {
    setUser((prev) => {
      const merged = prev ? { ...prev, ...updatedData } : updatedData;
      if (merged) {
        localStorage.setItem("user", JSON.stringify(merged));
      } else {
        localStorage.removeItem("user");
      }
      return merged;
    });

    const targetUid = user?.uid || user?._id || auth?.currentUser?.uid;
    if (targetUid) {
      updateUserDocument(targetUid, updatedData).catch(() => {});
      if (updatedData.isLookingForRoommate !== undefined || updatedData.cleanlinessLevel || updatedData.preferences) {
        syncRoommateProfile({ ...user, ...updatedData, uid: targetUid }).catch(() => {});
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        signUp,
        signInWithGoogle,
        signInWithEmail,
        sendPasswordReset,
        signOut,
        updateUser,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
