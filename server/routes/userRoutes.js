import express from "express";
import {
  getMe,
  getUsers,
  getStudyBuddies,
  getUserById,
  searchUsers,
  getSavedProfiles,
  toggleSaveProfile,
} from "../controllers/userController.js";
import { updateProfile, getProfile } from "../controllers/profileController.js";
import { protect } from "../middleware/auth.js";
import validate from "../middleware/validate.js";
import { updateProfileSchema } from "../validators/profileValidator.js";

const router = express.Router();

router.use(protect); // All user routes are protected

router.get("/me", getMe);
router.get("/profile", getProfile);
router.put("/profile", validate(updateProfileSchema), updateProfile);
router.get("/saved", getSavedProfiles);
router.get("/search", searchUsers);
router.get("/study-buddies", getStudyBuddies);
router.post("/:userId/save", toggleSaveProfile);
router.get("/", getUsers);
router.get("/:userId", getUserById);

export default router;
