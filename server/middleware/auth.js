import { getAdminAuth, getFirestoreDb } from "../config/firebaseAdmin.js";
import { docToObj, sanitizeUser } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

// Firebase Admin error codes that really mean "this login is not valid".
// Anything else (network, cold start, admin SDK not ready) is a server problem.
const TOKEN_ERROR_CODES = new Set([
  "auth/id-token-expired", "auth/id-token-revoked", "auth/invalid-id-token",
  "auth/argument-error", "auth/invalid-argument", "auth/user-disabled", "auth/user-not-found",
]);
export const isTokenProblem = (error) => TOKEN_ERROR_CODES.has(error?.code) || error?.errorInfo?.code && TOKEN_ERROR_CODES.has(error.errorInfo.code);

export const verifyFirebaseToken = async (token) => {
  const adminAuth = getAdminAuth();
  return await adminAuth.verifyIdToken(token);
};

export const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401);
    return next(new Error("Not authorized, no token provided"));
  }

  const token = authHeader.split(" ")[1]?.trim();
  if (!token) {
    res.status(401);
    return next(new Error("Not authorized, no token provided"));
  }

  let decoded;
  try {
    decoded = await verifyFirebaseToken(token);
  } catch (error) {
    logger.error(`Firebase token verification failed: ${error.message}`);
    res.status(isTokenProblem(error) ? 401 : 503);
    return next(new Error(isTokenProblem(error)
      ? "Not authorized, token verification failed"
      : "Sign-in check is temporarily unavailable, please retry"));
  }

  try {
    const uid = decoded.uid;

    const db = getFirestoreDb();
    const userDoc = await db.collection("users").doc(uid).get();

    if (!userDoc.exists) {
      res.status(404);
      return next(new Error("User profile not found"));
    }

    const userData = sanitizeUser(docToObj(userDoc));
    if (userData.accountStatus === "disabled") {
      res.status(403);
      return next(new Error("Account is disabled"));
    }

    req.auth = decoded;
    req.user = userData;
    return next();
  } catch (error) {
    // The login itself was valid - this is a database/server hiccup, not a reason to log the user out
    logger.error(`Loading user profile failed: ${error.message}`);
    res.status(503);
    return next(new Error("Profile is temporarily unavailable, please retry"));
  }
};

export const protectTokenOnly = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401);
    return next(new Error("Not authorized, no token provided"));
  }

  const token = authHeader.split(" ")[1]?.trim();
  if (!token) {
    res.status(401);
    return next(new Error("Not authorized, no token provided"));
  }

  try {
    const decoded = await verifyFirebaseToken(token);
    req.auth = decoded;
    return next();
  } catch (error) {
    logger.error(`Firebase token verification failed: ${error.message}`);
    res.status(isTokenProblem(error) ? 401 : 503);
    return next(new Error(isTokenProblem(error)
      ? "Not authorized, token verification failed"
      : "Sign-in check is temporarily unavailable, please retry"));
  }
};
