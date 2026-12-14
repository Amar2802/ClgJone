import { getAdminAuth, getFirestoreDb } from "../config/firebaseAdmin.js";
import { docToObj, sanitizeUser } from "../utils/firestoreHelpers.js";
import logger from "../utils/logger.js";

export const verifyFirebaseToken = async (token) => {
  const adminAuth = getAdminAuth();
  return await adminAuth.verifyIdToken(token, true);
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
    const authErr = new Error("Not authorized, token verification failed");
    if (error?.code === "auth/id-token-expired") authErr.code = "TOKEN_EXPIRED";
    else if (error?.code === "auth/id-token-revoked") authErr.code = "TOKEN_REVOKED";
    else if (error?.code === "auth/user-disabled") authErr.code = "ACCOUNT_DISABLED";
    else authErr.code = "INVALID_TOKEN";
    res.status(401);
    return next(authErr);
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
    logger.error(`Failed to load user profile for ${decoded.uid}: ${error.message}`);
    return next(error);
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
    res.status(401);
    return next(new Error("Not authorized, token verification failed"));
  }
};
