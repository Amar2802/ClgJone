import {
  doc,
  updateDoc,
  onSnapshot,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  deleteField,
} from "firebase/firestore";
import { db } from "@/config/firebase";

// Same data as the mobile app:
//  - users/{me}.blockedUsers : uids I blocked (Firestore rules stop them messaging me)
//  - chats/{id}/messages and community_rooms/{id}/messages : edit (2 min) / delete

export const EDIT_WINDOW_MS = 2 * 60 * 1000;

export const canEditMessage = (msg, isMe) =>
  Boolean(
    isMe &&
      !msg?.isDeleted &&
      msg?.status !== "pending" &&
      msg?.status !== "failed" &&
      (msg?.type || "text") === "text" &&
      msg?.createdAt &&
      Date.now() - new Date(msg.createdAt).getTime() < EDIT_WINDOW_MS
  );

/** Live set of people I blocked */
export const subscribeToBlockedUsers = (uid, onUpdate) => {
  if (!uid) return () => {};
  return onSnapshot(
    doc(db, "users", uid),
    (snap) => onUpdate(new Set(snap.data()?.blockedUsers || [])),
    () => onUpdate(new Set())
  );
};

/** Live: has otherUid blocked me? */
export const subscribeToBlockedBy = (myUid, otherUid, onUpdate) => {
  if (!myUid || !otherUid) return () => {};
  return onSnapshot(
    doc(db, "users", otherUid),
    (snap) => onUpdate((snap.data()?.blockedUsers || []).includes(myUid)),
    () => onUpdate(false)
  );
};

export const blockUser = (myUid, otherUid) =>
  updateDoc(doc(db, "users", myUid), { blockedUsers: arrayUnion(otherUid) });

export const unblockUser = (myUid, otherUid) =>
  updateDoc(doc(db, "users", myUid), { blockedUsers: arrayRemove(otherUid) });

const messageRef = ({ chatId, roomId, messageId }) =>
  chatId
    ? doc(db, "chats", chatId, "messages", messageId)
    : doc(db, "community_rooms", roomId, "messages", messageId);

/** Edit my message (allowed for 2 minutes after sending) */
export const editMessage = ({ chatId, roomId, messageId, content }) =>
  updateDoc(messageRef({ chatId, roomId, messageId }), {
    content,
    isEdited: true,
    editedAt: serverTimestamp(),
  });

/** Delete my message for everyone (same as the mobile app) */
export const deleteMessageForEveryone = ({ chatId, roomId, messageId }) =>
  updateDoc(messageRef({ chatId, roomId, messageId }), {
    content: "This message was deleted",
    isDeleted: true,
    deletedAt: serverTimestamp(),
    fileUrl: deleteField(),
    imageUrl: deleteField(),
    fileName: deleteField(),
  });
