import {
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  increment,
  query,
  where,
  orderBy,
  limitToLast,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

/**
 * Message type in the same words the mobile app uses: "text" | "image" | "pdf".
 * Accepts the Cloudinary upload result ({ url, kind, mimeType, name }).
 */
export const getMessageType = (media) => {
  if (!media?.url) return "text";
  if (media.kind && ["image", "video", "audio", "pdf", "file"].includes(media.kind)) {
    return media.kind;
  }
  if (
    media.kind === "pdf" ||
    media.mimeType === "application/pdf" ||
    /\.pdf($|\?)/i.test(media.name || media.url)
  ) {
    return "pdf";
  }
  if (media.mimeType?.startsWith("video/")) return "video";
  if (media.mimeType?.startsWith("audio/")) return "audio";
  if (media.mimeType?.startsWith("image/")) return "image";
  return "file";
};

/** Message fields for an attachment - same shape the mobile app writes. */
const buildMediaFields = (media) => {
  const type = getMessageType(media);
  if (type === "text") {
    return { type, imageUrl: null, fileUrl: null, fileName: null };
  }
  return {
    type,
    imageUrl: type === "image" ? media.url : null,
    fileUrl: media.url,
    fileName: media.name || (type === "pdf" ? "document.pdf" : `attachment.${type}`),
    ...(media.duration ? { duration: media.duration } : {}),
  };
};

const getPreviewText = (content, type) =>
  content ||
  (type === "pdf"
    ? "📄 PDF"
    : type === "image"
    ? "📷 Image"
    : type === "video"
    ? "🎥 Video"
    : type === "audio"
    ? "🎤 Voice message"
    : type === "file"
    ? "📎 Attachment"
    : "");

/**
 * Deterministically find or create a 1:1 chat between two user UIDs
 */
/**
 * Find the existing 1:1 chat between two users WITHOUT creating one.
 * Uses the same chats/{id} documents as the mobile app. Chat records written by
 * the website's Express server (they have a `chatType` field and keep their
 * messages elsewhere) are skipped, so web and phone always open the same chat.
 */
export const findPersonalChat = async (currentUserId, peerId) => {
  if (!currentUserId || !peerId) return null;
  const chatsCol = collection(db, "chats");
  const snap = await getDocs(query(chatsCol, where("participants", "array-contains", currentUserId)));
  const candidates = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((c) => (c.participants || []).includes(peerId) && !c.chatType);
  if (candidates.length === 0) return null;
  const time = (c) => c.lastMessageTime?.toMillis?.() || 0;
  candidates.sort((a, b) => time(b) - time(a)); // most recently used first
  return candidates[0];
};

export const getOrCreatePersonalChat = async (currentUserId, peerId) => {
  if (!currentUserId || !peerId) throw new Error("Both user IDs are required to open a chat");

  const existing = await findPersonalChat(currentUserId, peerId);
  if (existing) return existing;

  const chatsCol = collection(db, "chats");
  // Create new chat document
  const newChatData = {
    participants: [currentUserId, peerId],
    lastMessage: "",
    lastMessageTime: serverTimestamp(),
    unreadCounts: {
      [currentUserId]: 0,
      [peerId]: 0,
    },
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(chatsCol, newChatData);
  return { id: docRef.id, ...newChatData };
};

/**
 * Subscribe to the list of personal chats for the current user
 */
export const subscribeToUserChats = (currentUserId, onUpdate, onError) => {
  if (!currentUserId) return () => {};
  const chatsCol = collection(db, "chats");
  const q = query(chatsCol, where("participants", "array-contains", currentUserId));

  return onSnapshot(
    q,
    (snap) => {
      const chats = snap.docs.map((d) => ({
        id: d.id,
        _id: d.id,
        ...d.data(),
        lastMessageTime: d.data().lastMessageTime?.toDate
          ? d.data().lastMessageTime.toDate()
          : (d.data().lastMessageTime || new Date()),
      }));
      // Sort by lastMessageTime descending
      chats.sort((a, b) => (b.lastMessageTime?.getTime?.() || 0) - (a.lastMessageTime?.getTime?.() || 0));
      onUpdate(chats);
    },
    (err) => {
      console.warn("[Firestore chats] subscribeToUserChats error:", err);
      if (onError) onError(err);
    }
  );
};

/**
 * Map Firestore message document to the structure expected by Chat.jsx
 */
export const mapFirestoreMessageToApp = (data, id) => {
  const createdAt = data.timestamp?.toDate
    ? data.timestamp.toDate()
    : (data.createdAt?.toDate ? data.createdAt.toDate() : (data.createdAt || data.timestamp || new Date()));

  return {
    _id: id,
    id: id,
    content: data.content || "",
    chatId: data.chatId || "",
    sender: {
      _id: data.senderId,
      id: data.senderId,
      name: data.senderName || "Unknown",
      profileImage: data.senderAvatarUrl || "",
    },
    senderId: data.senderId,
    senderName: data.senderName || "Unknown",
    receiver: data.receiverId ? { _id: data.receiverId } : undefined,
    receiverId: data.receiverId,
    createdAt: createdAt.toISOString ? createdAt.toISOString() : new Date().toISOString(),
    timestamp: createdAt,
    isRead: Boolean(data.isRead),
    isDelivered: Boolean(data.isDelivered || data.deliveredAt || data.isRead),
    isDeleted: Boolean(data.isDeleted),
    deletedFor: Array.isArray(data.deletedFor) ? data.deletedFor : [],
    isEdited: Boolean(data.isEdited),
    isPinned: Boolean(data.isPinned),
    reactions: data.reactions && typeof data.reactions === "object" ? data.reactions : {},
    replyTo: data.replyTo || null,
    duration: data.duration || null,
    clientTempId: data.clientTempId || null,
    type: data.type || "text",
    imageUrl: data.imageUrl || data.fileUrl || "",
    media: data.fileUrl || data.imageUrl
      ? {
          url: data.fileUrl || data.imageUrl,
          name: data.fileName || "attachment",
          kind: data.type || "file",
          duration: data.duration || null,
          mimeType:
            data.type === "image"
              ? "image/jpeg"
              : data.type === "pdf"
              ? "application/pdf"
              : data.type === "audio"
              ? "audio/webm"
              : data.type === "video"
              ? "video/mp4"
              : "",
        }
      : undefined,
  };
};

/**
 * Real-time subscription to messages in a 1:1 chat
 */
export const subscribeToChatMessages = (chatId, onUpdate, onError, messageLimit = 200) => {
  if (!chatId) return () => {};
  const messagesCol = collection(db, "chats", chatId, "messages");
  // The LATEST messages (limitToLast), not the oldest ones - otherwise new
  // messages in a long chat never show up.
  const q = query(messagesCol, orderBy("timestamp", "asc"), limitToLast(messageLimit));

  return onSnapshot(
    q,
    (snap) => {
      const messages = snap.docs.map((d) => mapFirestoreMessageToApp(d.data(), d.id));
      onUpdate(messages);
    },
    (err) => {
      console.warn(`[Firestore chats] subscribeToChatMessages for ${chatId} error:`, err);
      if (onError) onError(err);
    }
  );
};

/**
 * Send a 1:1 personal message to Firestore
 */
export const sendPersonalChatMessage = async ({
  chatId,
  senderId,
  senderName,
  senderAvatarUrl,
  receiverId,
  content,
  media,
  replyTo,
  clientTempId,
}) => {
  if (!chatId || !senderId) throw new Error("chatId and senderId are required to send message");

  const messagesCol = collection(db, "chats", chatId, "messages");
  const messageData = {
    ...(clientTempId ? { clientTempId } : {}),
    chatId,
    senderId,
    senderName: senderName || "Student",
    senderAvatarUrl: senderAvatarUrl || "",
    content: content || "",
    timestamp: serverTimestamp(),
    isRead: false,
    ...buildMediaFields(media),
    ...(replyTo ? { replyTo } : {}),
    isEdited: false,
    isDeleted: false,
  };

  if (receiverId) {
    messageData.receiverId = receiverId;
  }

  const docRef = await addDoc(messagesCol, messageData);

  // Update chat summary. updateDoc (not setDoc) so "unreadCounts.<uid>" is a
  // nested path that adds 1 - setDoc would create a junk field named
  // "unreadCounts.<uid>" and the mobile badge would never change.
  const chatDocRef = doc(db, "chats", chatId);
  await updateDoc(chatDocRef, {
    lastMessage: getPreviewText(content, messageData.type),
    lastMessageTime: serverTimestamp(),
    ...(receiverId ? { [`unreadCounts.${receiverId}`]: increment(1) } : {}),
  });

  // "Shared files" list used by the mobile app
  if (messageData.fileUrl) {
    try {
      await addDoc(collection(db, "chat_media"), {
        chatId,
        messageId: docRef.id,
        senderId,
        senderName: messageData.senderName,
        fileUrl: messageData.fileUrl,
        fileName: messageData.fileName,
        type: messageData.type,
        timestamp: serverTimestamp(),
      });
    } catch (e) {
      console.warn("[Firestore chats] Failed to write chat_media record:", e);
    }
  }

  // Send push trigger notification document for mobile app
  if (receiverId) {
    try {
      await addDoc(collection(db, "personal_message_notifications"), {
        receiverId,
        senderId,
        senderName: senderName || "Student",
        preview: getPreviewText(content, messageData.type) || "New message",
        createdAt: serverTimestamp(),
      });
    } catch (e) {
      console.warn("[Firestore chats] Failed to write push notification trigger:", e);
    }
  }

  return { id: docRef.id, ...messageData };
};

/**
 * Real-time subscription to community room messages
 */
export const subscribeToCommunityMessages = (roomId = "global", onUpdate, onError, messageLimit = 200) => {
  const normRoom = roomId || "global";
  const messagesCol = collection(db, "community_rooms", normRoom, "messages");
  // Newest N messages, oldest first (limit() alone showed the OLDEST 50)
  const q = query(messagesCol, orderBy("timestamp", "asc"), limitToLast(messageLimit));

  return onSnapshot(
    q,
    (snap) => {
      const messages = snap.docs.map((d) => mapFirestoreMessageToApp(d.data(), d.id));
      onUpdate(messages);
    },
    (err) => {
      console.warn(`[Firestore community] subscribeToCommunityMessages for ${normRoom} error:`, err);
      if (onError) onError(err);
    }
  );
};

/**
 * Send a community message to Firestore
 */
export const sendCommunityChatMessage = async ({
  roomId = "global",
  senderId,
  senderName,
  senderAvatarUrl,
  content,
  media,
  replyTo,
  clientTempId,
}) => {
  const normRoom = roomId || "global";
  const roomDocRef = doc(db, "community_rooms", normRoom);

  // Ensure room exists
  await setDoc(
    roomDocRef,
    {
      id: normRoom,
      name: normRoom === "global" ? "Community" : normRoom,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  const messagesCol = collection(db, "community_rooms", normRoom, "messages");
  const messageData = {
    ...(clientTempId ? { clientTempId } : {}),
    chatId: normRoom,
    senderId,
    senderName: senderName || "Student",
    senderAvatarUrl: senderAvatarUrl || "",
    content: content || "",
    timestamp: serverTimestamp(),
    isRead: true,
    ...buildMediaFields(media),
    ...(replyTo ? { replyTo } : {}),
  };

  const docRef = await addDoc(messagesCol, messageData);

  // "Shared files" list used by the mobile app
  if (messageData.fileUrl) {
    try {
      await addDoc(collection(db, "community_media"), {
        roomId: normRoom,
        messageId: docRef.id,
        senderId,
        senderName: messageData.senderName,
        fileUrl: messageData.fileUrl,
        fileName: messageData.fileName,
        type: messageData.type,
        timestamp: serverTimestamp(),
      });
    } catch (e) {
      console.warn("[Firestore community] Failed to write community_media record:", e);
    }
  }

  await setDoc(
    roomDocRef,
    {
      lastMessage: getPreviewText(content, messageData.type),
      lastMessageTime: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { id: docRef.id, ...messageData };
};

/**
 * Reset my unread counter for a 1:1 chat (same field the mobile app reads).
 */
export const markPersonalChatRead = async (chatId, uid) => {
  if (!chatId || !uid) return;
  try {
    await updateDoc(doc(db, "chats", chatId), { [`unreadCounts.${uid}`]: 0 });
  } catch (e) {
    console.warn("[Firestore chats] Failed to reset unread count:", e);
  }
};

/**
 * Report a Public Chat message for review (saved in "reports"; only the
 * person reporting can create it, nobody can read it from the app).
 */
export const reportCommunityMessage = async ({ type = "community_message", roomId = "global", message, reporterId, reason }) => {
  if (!reporterId || !message?._id) throw new Error("Nothing to report");
  await addDoc(collection(db, "reports"), {
    type,
    roomId,
    messageId: message._id,
    messageContent: message.content || "",
    reportedUserId: message.senderId || message.sender?._id || "",
    reporterId,
    reason: (reason || "").slice(0, 500),
    status: "open",
    createdAt: serverTimestamp(),
  });
};
