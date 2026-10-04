import express from "express";
import { signup, login, googleLogin, forgotPassword, resetPassword, logout, getAuthMe } from "../controllers/auth.js";
import validate from "../middleware/validate.js";
import { protect } from "../middleware/auth.js";
import { signupSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from "../validators/auth.js";

const router = express.Router();

router.post("/signup", validate(signupSchema), signup);
router.post("/register", validate(signupSchema), signup);
router.post("/login", validate(loginSchema), login);
router.post("/logout", logout);
router.get("/me", protect, getAuthMe);
router.post("/google", googleLogin); // Google verification does validation internally, but let's keep it safe.
router.post("/forgot-password", validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", validate(resetPasswordSchema), resetPassword);

export default router;
