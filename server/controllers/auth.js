import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import userRepository from "../repositories/userRepository.js";
import { OAuth2Client } from "google-auth-library";
import logger from "../utils/logger.js";
import sendEmail from "../utils/mailer.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";

const generateToken = (id) => {
  return jwt.sign({ id, uid: id }, process.env.JWT_SECRET || "default_jwt_secret_dev", {
    expiresIn: "30d",
  });
};

const formatAuthResponse = (user) => {
  const uid = user.uid || user._id?.toString();

  return {
    success: true,
    _id: uid,
    id: uid,
    uid,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    gender: user.gender || user.profile?.gender || "",
    bio: user.bio || user.profile?.bio || "",
    profileImage: user.profileImage || user.avatarUrl || user.profile?.profileImage || "",
    avatarUrl: user.avatarUrl || user.profileImage || "",
    coverImage: user.coverImage || user.bannerUrl || "",
    city: user.city || "",
    state: user.state || "",
    userType: user.userType || "Student",
    interests: user.interests || user.preferences?.interests || [],
    hobbies: user.hobbies || [],
    languages: user.languages || [],
    verificationStatus: user.verificationStatus || "not_verified",
    profile: user.profile || {},
    preferences: user.preferences || {},
    socialLinks: user.socialLinks || {},
    privacySettings: user.privacySettings || {},
    accommodationIntent: user.accommodationIntent || [],
    profileCompleted: Boolean(user.profileCompleted),
    token: generateToken(uid),
  };
};

// @desc    Register a new user
// @route   POST /api/auth/signup
// @access  Public
export const signup = async (req, res, next) => {
  const { name, email, password, phone } = req.body;

  try {
    const normalizedEmail = (email || "").toLowerCase().trim();
    const existing = await userRepository.findByEmail(normalizedEmail);

    if (existing) {
      res.status(400);
      if (existing.googleId && !existing.passwordHash) {
        throw new Error(
          "This email is registered using Google Sign-In. Please sign in with Google."
        );
      }
      throw new Error("User with this email already exists. Please log in.");
    }

    // Provision account in Firebase Auth if available
    let firebaseUid = null;
    if (firebaseAuth && typeof firebaseAuth.createUser === "function") {
      try {
        const fbRecord = await firebaseAuth.createUser({
          email: normalizedEmail,
          displayName: (name || "").trim(),
          password: password && password.length >= 6 ? password : undefined,
        });
        firebaseUid = fbRecord.uid;
      } catch (fbErr) {
        // Safe fallback if Firebase account already exists or mock mode
        if (fbErr.code === "auth/email-already-exists") {
          try {
            const existingFb = await firebaseAuth.getUserByEmail(normalizedEmail);
            firebaseUid = existingFb.uid;
          } catch (e) {}
        }
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = password ? await bcrypt.hash(password, salt) : "";

    const user = await userRepository.create({
      uid: firebaseUid,
      name: (name || "").trim(),
      email: normalizedEmail,
      passwordHash,
      phone: (phone || "").trim(),
    });

    logger.info(`User registered in Cloud Firestore: ${user.email} (UID: ${user.uid})`);
    res.status(201).json(formatAuthResponse(user));
  } catch (error) {
    next(error);
  }
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
export const login = async (req, res, next) => {
  const { email, password } = req.body;

  try {
    const normalizedEmail = (email || "").toLowerCase().trim();
    const user = await userRepository.findByEmail(normalizedEmail);

    if (!user) {
      res.status(401);
      throw new Error("Invalid email or password");
    }

    if (!user.passwordHash && user.googleId) {
      res.status(401);
      throw new Error(
        "This account was created with Google Sign-In. Please sign in using Google."
      );
    }

    if (user.passwordHash) {
      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        res.status(401);
        throw new Error("Invalid email or password");
      }
    }

    logger.info(`User logged in: ${user.email} (UID: ${user.uid})`);
    res.json(formatAuthResponse(user));
  } catch (error) {
    next(error);
  }
};

// @desc    Authenticate with Google OAuth
// @route   POST /api/auth/google
// @access  Public
export const googleLogin = async (req, res, next) => {
  const { token } = req.body;

  if (!token) {
    res.status(400);
    return next(new Error("Google token is required"));
  }

  try {
    let email, name, googleId, profileImage;

    // 1. First attempt verification via Firebase ID token
    if (firebaseAuth && typeof firebaseAuth.verifyIdToken === "function") {
      try {
        const decoded = await firebaseAuth.verifyIdToken(token);
        if (decoded && decoded.email) {
          email = decoded.email.toLowerCase();
          name = decoded.name || decoded.email.split("@")[0];
          googleId = decoded.uid;
          profileImage = decoded.picture || "";
        }
      } catch (fbErr) {
        // Fallback to OAuth2Client
      }
    }

    // 2. Google OAuth client verification
    if (!email) {
      const googleClientId = process.env.GOOGLE_CLIENT_ID;

      if (googleClientId && !googleClientId.startsWith("mock_")) {
        const client = new OAuth2Client(googleClientId);
        const ticket = await client.verifyIdToken({
          idToken: token,
          audience: googleClientId,
        });
        const payload = ticket.getPayload();

        if (!payload) {
          res.status(400);
          throw new Error("Google verification failed - empty payload");
        }

        email = payload.email?.toLowerCase();
        name = payload.name;
        googleId = payload.sub;
        profileImage = payload.picture;
      } else {
        if (process.env.NODE_ENV === "production") {
          res.status(500);
          throw new Error("Google authentication is not configured on the server");
        }

        const decoded = jwt.decode(token);
        if (decoded && (decoded.email || decoded.sub)) {
          email = decoded.email ? decoded.email.toLowerCase() : "google_mock_user@college.edu";
          name = decoded.name || decoded.given_name || "Google Mock Student";
          googleId = decoded.sub || "mockgoogle12345";
          profileImage = decoded.picture || "";
        } else {
          res.status(400);
          throw new Error("Invalid Google token provided");
        }
      }
    }

    let user = (await userRepository.findById(googleId)) || (await userRepository.findByEmail(email));

    if (user) {
      const updates = {};
      if (!user.googleId) updates.googleId = googleId;
      if (profileImage && !user.profileImage) {
        updates.profileImage = profileImage;
        updates.avatarUrl = profileImage;
      }
      if (Object.keys(updates).length > 0) {
        user = await userRepository.update(user.uid, updates);
      }
    } else {
      user = await userRepository.create({
        uid: googleId,
        name,
        email,
        googleId,
        profileImage: profileImage || "",
        avatarUrl: profileImage || "",
      });
    }

    logger.info(`Google Authentication success for: ${user.email}`);
    res.json(formatAuthResponse(user));
  } catch (error) {
    logger.error(`Google authentication error: ${error.message}`);
    res.status(400);
    next(new Error(`Google authentication failed: ${error.message}`));
  }
};

// @desc    Request password recovery code
// @route   POST /api/auth/forgot-password
// @access  Public
export const forgotPassword = async (req, res, next) => {
  const { email } = req.body;

  try {
    const user = await userRepository.findByEmail(email);
    if (!user) {
      res.status(404);
      throw new Error("No user found with that email address");
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000);

    await userRepository.update(user.uid, {
      resetPasswordCode: code,
      resetPasswordExpires: expires,
    });

    await sendEmail({
      to: user.email,
      subject: "ClgJone Password Recovery Code",
      text: `Your password recovery code is: ${code}. It will expire in 15 minutes.`,
      html: `<div style="font-family: sans-serif; padding: 20px;">
        <h2>Password Recovery</h2>
        <p>You requested a password reset for your ClgJone account.</p>
        <p>Your 6-digit verification code is:</p>
        <h1 style="font-size: 32px; letter-spacing: 4px; color: #7c3aed; font-family: monospace;">${code}</h1>
        <p>This code will expire in 15 minutes.</p>
        <p>If you did not request this, you can safely ignore this email.</p>
      </div>`,
    });

    res.json({ message: "Verification code sent to email" });
  } catch (error) {
    next(error);
  }
};

// @desc    Reset password using recovery code
// @route   POST /api/auth/reset-password
// @access  Public
export const resetPassword = async (req, res, next) => {
  const { email, code, newPassword } = req.body;

  try {
    const user = await userRepository.findByEmail(email);
    if (!user) {
      res.status(404);
      throw new Error("No user found with that email address");
    }

    if (!user.resetPasswordCode || user.resetPasswordCode !== code) {
      res.status(400);
      throw new Error("Invalid verification code");
    }

    const expires = user.resetPasswordExpires ? new Date(user.resetPasswordExpires) : null;
    if (!expires || expires < new Date()) {
      res.status(400);
      throw new Error("Verification code has expired");
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    await userRepository.update(user.uid, {
      passwordHash,
      resetPasswordCode: "",
      resetPasswordExpires: null,
    });

    // Also update password in Firebase Auth if available
    if (firebaseAuth && typeof firebaseAuth.updateUser === "function") {
      try {
        await firebaseAuth.updateUser(user.uid, { password: newPassword });
      } catch (fbErr) {}
    }

    logger.info(`Password reset successfully for user: ${user.email}`);
    res.json({ message: "Password reset successfully. You can now log in." });
  } catch (error) {
    next(error);
  }
};

// @desc    Logout user / clear session
// @route   POST /api/auth/logout
// @access  Public
export const logout = async (req, res) => {
  res.json({ message: "Logged out successfully" });
};

// @desc    Get currently authenticated user
// @route   GET /api/auth/me
// @access  Private
export const getAuthMe = async (req, res, next) => {
  try {
    const user = await userRepository.findById(req.user.uid || req.user._id);
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }
    const sanitized = { ...user };
    delete sanitized.passwordHash;
    delete sanitized.resetPasswordCode;
    delete sanitized.resetPasswordExpires;
    res.json(sanitized);
  } catch (error) {
    next(error);
  }
};
