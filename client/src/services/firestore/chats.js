import {
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

/**
 * Deterministically find or create a 1:1 chat between two user UIDs
 */
export const getOrCreatePersonalChat = async (currentUserId, peerId) => {
  if (!currentUserId || !peerId) throw new Error("Both user IDs are required to open a chat");

  // Check if a chat already exists containing currentUserId
  const chatsCol = collection(db, "chats");
  const q = query(chatsCol, where("participants", "array-contains", currentUserId));
  const snap = await getDocs(q);

  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const participants = data.participants || [];
    if (participants.includes(peerId)) {
      return { id: docSnap.id, ...data };
    }
  }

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
    type: data.type || "text",
    imageUrl: data.imageUrl || data.fileUrl || "",
    media: data.fileUrl || data.imageUrl
      ? {
          url: data.fileUrl || data.imageUrl,
          name: data.fileName || "attachment",
          mimeType: data.type === "image" ? "image/jpeg" : (data.type === "pdf" ? "application/pdf" : ""),
        }
      : undefined,
  };
};

/**
 * Real-time subscription to messages in a 1:1 chat
 */
export const subscribeToChatMessages = (chatId, onUpdate, onError, messageLimit = 50) => {
  if (!chatId) return () => {};
  const messagesCol = collection(db, "chats", chatId, "messages");
  const q = query(messagesCol, orderBy("timestamp", "asc"), limit(messageLimit));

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
}) => {
  if (!chatId || !senderId) throw new Error("chatId and senderId are required to send message");

  const messagesCol = collection(db, "chats", chatId, "messages");
  const messageData = {
    chatId,
    senderId,
    senderName: senderName || "Student",
    senderAvatarUrl: senderAvatarUrl || "",
    content: content || "",
    timestamp: serverTimestamp(),
    isRead: false,
    type: media?.mimeType?.startsWith("image/") ? "image" : (media?.mimeType?.includes("pdf") ? "pdf" : "text"),
    imageUrl: media?.url || null,
    fileUrl: media?.url || null,
    fileName: media?.name || null,
    isEdited: false,
    isDeleted: false,
  };

  if (receiverId) {
    messageData.receiverId = receiverId;
  }

  const docRef = await addDoc(messagesCol, messageData);

  // Update chat summary
  const chatDocRef = doc(db, "chats", chatId);
  await setDoc(
    chatDocRef,
    {
      lastMessage: content || (media ? "[Attachment]" : ""),
      lastMessageTime: serverTimestamp(),
      ...(receiverId
        ? {
            [`unreadCounts.${receiverId}`]: 1,
          }
        : {}),
    },
    { merge: true }
  );

  // Send push trigger notification document for mobile app
  if (receiverId) {
    try {
      await addDoc(collection(db, "personal_message_notifications"), {
        receiverId,
        senderId,
        senderName: senderName || "Student",
        preview: content || (media ? "[Attachment]" : "New message"),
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
export const subscribeToCommunityMessages = (roomId = "global", onUpdate, onError, messageLimit = 50) => {
  const normRoom = roomId || "global";
  const messagesCol = collection(db, "community_rooms", normRoom, "messages");
  const q = query(messagesCol, orderBy("timestamp", "asc"), limit(messageLimit));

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
    chatId: normRoom,
    senderId,
    senderName: senderName || "Student",
    senderAvatarUrl: senderAvatarUrl || "",
    content: content || "",
    timestamp: serverTimestamp(),
    isRead: true,
    type: media?.mimeType?.startsWith("image/") ? "image" : (media?.mimeType?.includes("pdf") ? "pdf" : "text"),
    imageUrl: media?.url || null,
    fileUrl: media?.url || null,
    fileName: media?.name || null,
  };

  const docRef = await addDoc(messagesCol, messageData);

  await setDoc(
    roomDocRef,
    {
      lastMessage: content || (media ? "[Attachment]" : ""),
      lastMessageTime: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { id: docRef.id, ...messageData };
};
