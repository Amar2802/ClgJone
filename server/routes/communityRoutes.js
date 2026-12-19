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
  pinCommunityAnnouncement,
  getCommunityPolls,
  createCommunityPoll,
  voteCommunityPoll,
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

// Community Messages, Announcements & Polls routes
router.get("/:id/messages", getCommunityMessages);
router.post("/:id/messages", sendCommunityMessageFromCommunityRoute);
router.put("/:id/announcement", pinCommunityAnnouncement);
router.get("/:id/polls", getCommunityPolls);
router.post("/:id/polls", createCommunityPoll);
router.post("/:id/polls/:pollId/vote", voteCommunityPoll);

export default router;
