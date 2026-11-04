import jwt from "jsonwebtoken";
import userRepository from "../repositories/userRepository.js";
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

      // 1. Primary: Verify as Firebase ID token (Shared with Flutter mobile app)
      if (firebaseAuth && typeof firebaseAuth.verifyIdToken === "function") {
        try {
          const decodedFirebase = await firebaseAuth.verifyIdToken(token);
          if (decodedFirebase && decodedFirebase.uid) {
            req.firebaseUser = decodedFirebase;

            // Retrieve canonical user from Cloud Firestore
            let user = await userRepository.findById(decodedFirebase.uid);

            if (!user && decodedFirebase.email) {
              user = await userRepository.findByEmail(decodedFirebase.email);
            }

            // Auto-provision initial Firestore profile if user registered on mobile
            if (!user && decodedFirebase.email) {
              try {
                user = await userRepository.create({
                  uid: decodedFirebase.uid,
                  email: decodedFirebase.email.toLowerCase(),
                  name: decodedFirebase.name || decodedFirebase.email.split("@")[0],
                  profileImage: decodedFirebase.picture || "",
                  avatarUrl: decodedFirebase.picture || "",
                  profileCompleted: false,
                  verificationStatus: "not_verified",
                });
                logger.info(`Provisioned Firestore profile for Firebase UID: ${decodedFirebase.uid}`);
              } catch (createErr) {
                user = await userRepository.findById(decodedFirebase.uid);
              }
            }

            if (user) {
              req.user = user;
              return next();
            }
          }
        } catch (firebaseErr) {
          // Token is not a Firebase token; fall through to verification check
        }
      }

      // 2. Secondary fallback: Verify legacy JWT token
      if (process.env.JWT_SECRET) {
        try {
          const decoded = jwt.verify(token, process.env.JWT_SECRET);
          const userId = decoded.id || decoded.uid;
          const user = await userRepository.findById(userId);

          if (user) {
            req.user = user;
            return next();
          }
        } catch (jwtErr) {
          // JWT invalid
        }
      }

      res.status(401);
      throw new Error("Not authorized, token verification failed");
    } catch (error) {
      res.status(401);
      return next(error);
    }
  }

  res.status(401);
  return next(new Error("Not authorized, no token provided"));
};

export const adminOnly = (req, res, next) => {
  if (req.user && (req.user.userType === "admin" || req.user.role === "admin")) {
    next();
  } else {
    res.status(403);
    next(new Error("Not authorized as an admin"));
  }
};
