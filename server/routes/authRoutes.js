import express from "express";
import { syncSession, logout, getAuthMe } from "../controllers/authController.js";
import { protect, protectTokenOnly } from "../middleware/auth.js";

const router = express.Router();

router.post("/session", protectTokenOnly, syncSession);
router.post("/logout", logout);
router.get("/me", protect, getAuthMe);

export default router;
