import jwt from "jsonwebtoken";
import User from "../models/User.js";
import logger from "../utils/logger.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith("Bearer")
  ) {
    try {
      token = req.headers.authorization.split(" ")[1];

      // 1. Attempt verification as Firebase ID token
      if (firebaseAuth && typeof firebaseAuth.verifyIdToken === "function") {
        try {
          const decodedFirebase = await firebaseAuth.verifyIdToken(token);
          if (decodedFirebase && decodedFirebase.uid) {
            req.firebaseUser = decodedFirebase;

            // Find or associate corresponding MongoDB document for legacy controllers
            let user = await User.findOne({
              $or: [
                { googleId: decodedFirebase.uid },
                { email: (decodedFirebase.email || "").toLowerCase() },
              ],
            }).select("-password");

            // If user exists only in Firebase (e.g., registered via mobile app), create local mirror
            if (!user && decodedFirebase.email) {
              try {
                user = await User.create({
                  email: decodedFirebase.email.toLowerCase(),
                  name: decodedFirebase.name || decodedFirebase.email.split("@")[0],
                  googleId: decodedFirebase.uid,
                  profileImage: decodedFirebase.picture || "",
                  profileCompleted: false,
                  verificationStatus: "unverified",
                });
                logger.info(`Provisioned local shadow user for Firebase UID: ${decodedFirebase.uid}`);
              } catch (createErr) {
                // If race condition created it in parallel
                user = await User.findOne({ email: decodedFirebase.email.toLowerCase() }).select("-password");
              }
            }

            if (user) {
              user.firebaseUid = decodedFirebase.uid;
              req.user = user;
              return next();
            }
          }
        } catch (firebaseErr) {
          // Token is not a valid Firebase token; fall through to legacy JWT check
        }
      }

      // 2. Fallback: Verify legacy JWT for transition period and existing automated tests
      if (process.env.JWT_SECRET) {
        try {
          const decodedJwt = jwt.verify(token, process.env.JWT_SECRET);
          if (decodedJwt && decodedJwt.id) {
            req.user = await User.findById(decodedJwt.id).select("-password");
            if (!req.user) {
              res.status(401);
              return next(new Error("Not authorized, user not found"));
            }
            return next();
          }
        } catch (jwtErr) {
          logger.error(`Token verification failed: ${jwtErr.message}`);
          res.status(401);
          return next(new Error("Not authorized, token verification failed"));
        }
      }

      res.status(401);
      return next(new Error("Not authorized, token verification failed"));
    } catch (error) {
      logger.error(`Token verification failed: ${error.message}`);
      res.status(401);
      return next(new Error("Not authorized, token verification failed"));
    }
  }

  if (!token) {
    res.status(401);
    return next(new Error("Not authorized, no token provided"));
  }
};
