import express from "express";
import {
  getProfile,
  updateProfile,
  updatePreferences,
  updatePrivacy,
  verifyProfile,
  uploadImage,
  deleteAccount,
} from "../controllers/profileController.js";
import { protect } from "../middleware/auth.js";
import validate from "../middleware/validate.js";
import {
  updateProfileSchema,
  updatePreferencesSchema,
  updatePrivacySchema,
  verifyProfileSchema,
} from "../validators/profileValidator.js";

const router = express.Router();

router.use(protect);

router.get("/", getProfile);
router.put("/", validate(updateProfileSchema), updateProfile);
router.put("/preferences", validate(updatePreferencesSchema), updatePreferences);
router.put("/privacy", validate(updatePrivacySchema), updatePrivacy);
router.put("/verify", validate(verifyProfileSchema), verifyProfile);
router.post("/image", uploadImage);
router.delete("/", deleteAccount);

export default router;
