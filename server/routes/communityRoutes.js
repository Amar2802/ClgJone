import express from "express";
import { protect } from "../middleware/auth.js";
import {
  createCommunity,
  getCommunities,
  getCommunityById,
  updateCommunity,
  deleteCommunity,
  joinCommunity,
  leaveCommunity,
  approveJoinRequest,
  rejectJoinRequest,
  getCommunityMessages,
  sendCommunityMessageFromCommunityRoute,
} from "../controllers/communityController.js";

const router = express.Router();

router.use(protect);

router.route("/")
  .get(getCommunities)
  .post(createCommunity);

router.route("/:id")
  .get(getCommunityById)
  .put(updateCommunity)
  .delete(deleteCommunity);

router.post("/:id/join", joinCommunity);
router.post("/:id/leave", leaveCommunity);
router.post("/:id/requests/:userId/approve", approveJoinRequest);
router.post("/:id/requests/:userId/reject", rejectJoinRequest);

// Community Messages routes
router.get("/:id/messages", getCommunityMessages);
router.post("/:id/messages", sendCommunityMessageFromCommunityRoute);

export default router;
