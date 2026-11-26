import express from "express";
import {
  getConnections,
  sendConnectionRequest,
  updateConnectionStatus,
  removeConnection,
  getConnectionStatus,
} from "../controllers/connectionController.js";
import { protect } from "../middleware/auth.js";

const router = express.Router();

router.use(protect);

router.get("/", getConnections);
router.post("/request", sendConnectionRequest);
router.patch("/:id", updateConnectionStatus);
router.put("/:id", updateConnectionStatus);
router.delete("/:id", removeConnection);
router.get("/status/:targetUserId", getConnectionStatus);

export default router;
