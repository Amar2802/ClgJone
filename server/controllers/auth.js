import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { OAuth2Client } from "google-auth-library";
import logger from "../utils/logger.js";
import sendEmail from "../utils/mailer.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";
import { syncUserToFirestore } from "../services/firestoreService.js";

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: "30d",
  });
};

const formatAuthResponse = (user) => {
  const uid = user.firebaseUid || user.googleId || user._id?.toString();

  // Background sync to Firestore without delaying response
  try {
    syncUserToFirestore(user, uid).catch((err) => {
      logger.warn(`Firestore background sync warning: ${err.message}`);
    });
  } catch (err) {
    // Non-blocking sync
  }

  return {
    success: true,
    _id: user._id,
    id: user._id,
    uid,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    gender: user.gender || user.profile?.gender || "",
    bio: user.bio || user.profile?.bio || "",
    profileImage: user.profileImage || user.profile?.profileImage || "",
    coverImage: user.coverImage || "",
    city: user.city || "",
    state: user.state || "",
    userType: user.userType || "Student",
    interests: user.interests || user.preferences?.interests || [],
    hobbies: user.hobbies || [],
    languages: user.languages || [],
    verificationStatus: user.verificationStatus || "unverified",
    profile: user.profile || {},
    preferences: user.preferences || {},
    socialLinks: user.socialLinks || {},
    privacySettings: user.privacySettings || {},
    accommodationIntent: user.accommodationIntent || [],
    profileCompleted: Boolean(user.profileCompleted),
    token: generateToken(user._id),
  };
};

// @desc    Register a new user
// @route   POST /api/auth/signup
// @access  Public
export const signup = async (req, res, next) => {
  const { name, email, password, phone } = req.body;

  try {
    const normalizedEmail = (email || "").toLowerCase().trim();
    const userExists = await User.findOne({ email: normalizedEmail });

    if (userExists) {
      res.status(400);
      if (userExists.googleId && !userExists.password) {
        throw new Error(
          "This email is registered using Google Sign-In. Please sign in with Google or use Forgot Password to set a password."
        );
      }
      throw new Error("User with this email already exists. Please log in.");
    }

    const user = await User.create({
      name: (name || "").trim(),
      email: normalizedEmail,
      password,
      phone: (phone || "").trim(),
    });

    if (user) {
      logger.info(`User registered: ${user.email}`);
      res.status(201).json(formatAuthResponse(user));
    } else {
      res.status(400);
      throw new Error("Invalid user data");
    }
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
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      res.status(401);
      throw new Error("Invalid email or password");
    }

    // Check if account was created via Google without a password
    if (!user.password && user.googleId) {
      res.status(401);
      throw new Error(
        "This account was created with Google Sign-In. Please sign in using Google."
      );
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      res.status(401);
      throw new Error("Invalid email or password");
    }

    logger.info(`User logged in: ${user.email}`);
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

    // First attempt verification via Firebase ID token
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
        // Non-firebase token, fallback to OAuth2Client
      }
    }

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
      // In production, unverified tokens must never be accepted
      if (process.env.NODE_ENV === "production") {
        res.status(500);
        throw new Error("Google authentication is not configured on the server");
      }

      // Development mock decode only
      const decoded = jwt.decode(token);
      if (decoded && (decoded.email || decoded.sub)) {
        email = decoded.email ? decoded.email.toLowerCase() : "google_mock_user@college.edu";
        name = decoded.name || decoded.given_name || "Google Mock Student";
        googleId = decoded.sub || "mockgoogle12345";
        profileImage = decoded.picture || "";
        logger.info(`Google Mock Login: Decoded token directly for ${email}`);
      } else {
        res.status(400);
        throw new Error("Invalid Google token provided");
      }
    }
  }

    let user = await User.findOne({ $or: [{ googleId }, { email }] });

    if (user) {
      let userUpdated = false;
      if (!user.googleId) {
        user.googleId = googleId;
        userUpdated = true;
      }
      if (profileImage && !user.profileImage) {
        user.profileImage = profileImage;
        userUpdated = true;
      }
      if (userUpdated) {
        await user.save();
      }
    } else {
      user = await User.create({
        name,
        email,
        googleId,
        profileImage: profileImage || "",
        profile: {
          college: "",
          course: "",
          year: "",
        },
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
    const user = await User.findOne({ email });
    if (!user) {
      res.status(404);
      throw new Error("No user found with that email address");
    }

    // Generate random 6-digit code
    const code = Math.floor(100000 + Math.random() * 900000).toString();

    // Store in user model with 15 minutes expiration
    user.resetPasswordCode = code;
    user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    // Send email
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
    const user = await User.findOne({ email });
    if (!user) {
      res.status(404);
      throw new Error("No user found with that email address");
    }

    if (!user.resetPasswordCode || user.resetPasswordCode !== code) {
      res.status(400);
      throw new Error("Invalid verification code");
    }

    if (!user.resetPasswordExpires || user.resetPasswordExpires < new Date()) {
      res.status(400);
      throw new Error("Verification code has expired");
    }

    // Update password
    user.password = newPassword;
    // Clear reset tokens
    user.resetPasswordCode = "";
    user.resetPasswordExpires = null;
    await user.save();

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
    const user = await User.findById(req.user._id).select("-password -resetPasswordCode -resetPasswordExpires");
    if (!user) {
      res.status(404);
      throw new Error("User not found");
    }
    res.json(user);
  } catch (error) {
    next(error);
  }
};

