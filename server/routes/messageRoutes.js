import express from "express";
import {
  getChatLogs,
  getCommunityChatLogs,
  getChatMedia,
  sendMessage,
  sendCommunityMessage,
  markRead,
  markCommunityRead,
  uploadImage,
  clearChat,
  getMediaForPeer,
  reactToMessage,
  editMessageById,
  deleteMessageById,
  togglePinMessage,
  getConversationPreferences,
  updateConversationPreference,
} from "../controllers/messageController.js";
import { protect } from "../middleware/auth.js";
import validate from "../middleware/validate.js";
import { sendMessageSchema, sendCommunityMessageSchema } from "../validators/messageValidator.js";

const router = express.Router();

router.use(protect); // All message routes are protected

router.get("/preferences", getConversationPreferences);
router.put("/preferences/:chatKey", updateConversationPreference);
router.get("/community", getCommunityChatLogs);
router.get("/media", getChatMedia);
router.get("/media/:otherUserId", getMediaForPeer);
router.get("/:otherUserId", getChatLogs);
router.post("/", validate(sendMessageSchema), sendMessage);
router.post("/community", validate(sendCommunityMessageSchema), sendCommunityMessage);
router.put("/read/:senderId", markRead);
router.put("/community/read", markCommunityRead);
router.post("/upload", uploadImage);
router.post("/:messageId/react", reactToMessage);
router.patch("/:messageId", editMessageById);
router.patch("/:messageId/pin", togglePinMessage);
router.delete("/item/:messageId", deleteMessageById);
router.delete("/:otherUserId", clearChat);

export default router;
