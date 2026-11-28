import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import userRepository from "./userRepository.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
      increment: (n) => n,
    }
  );
};

export const normalizeMessage = (data = {}, docId = null) => {
  if (!data) return null;
  const id = docId || data.id || data._id;
  const timestamp = data.timestamp || data.createdAt;
  const jsDate = timestamp ? (timestamp.toDate ? timestamp.toDate() : new Date(timestamp)) : new Date();

  return {
    _id: id,
    id,
    chatId: data.chatId || "",
    sender: data.senderId || data.sender,
    senderId: data.senderId || data.sender,
    receiver: data.receiverId || data.receiver,
    receiverId: data.receiverId || data.receiver,
    senderName: data.senderName || "",
    senderAvatarUrl: data.senderAvatarUrl || "",
    content: data.content || "",
    type: data.type || "text",
    media: data.imageUrl || data.fileUrl ? {
      url: data.imageUrl || data.fileUrl,
      name: data.fileName || "attachment",
      kind: data.type || "file",
      mimeType: data.mimeType || "",
    } : null,
    imageUrl: data.imageUrl || null,
    fileUrl: data.fileUrl || null,
    fileName: data.fileName || null,
    isRead: Boolean(data.isRead),
    clientTempId: data.clientTempId || null,
    createdAt: jsDate,
    timestamp: jsDate,
  };
};

class MessageRepository {
  get chatsCollection() {
    return firestoreDb.collection("chats");
  }

  get communityCollection() {
    return firestoreDb.collection("community_rooms");
  }

  async getOrCreatePersonalChat(userAId, userBId) {
    const a = userAId.toString();
    const b = userBId.toString();

    // Query chats where participants contain userA
    const snap = await this.chatsCollection.where("participants", "array-contains", a).get();
    let existingChat = null;

    snap.forEach((doc) => {
      const parts = doc.data().participants || [];
      if (parts.includes(b)) {
        existingChat = { id: doc.id, ...doc.data() };
      }
    });

    if (existingChat) return existingChat;

    // Create deterministic ID or new document
    const pair = [a, b].sort().join("_");
    const chatId = `chat_${pair}`;
    const newChatData = {
      participants: [a, b],
      lastMessage: "",
      lastMessageTime: getFieldValue().serverTimestamp(),
      unreadCounts: { [a]: 0, [b]: 0 },
      createdAt: getFieldValue().serverTimestamp(),
    };

    await this.chatsCollection.doc(chatId).set(newChatData, { merge: true });
    return { id: chatId, ...newChatData };
  }

  async sendPersonalMessage(senderId, receiverId, messageData = {}) {
    const sId = senderId.toString();
    const rId = receiverId.toString();

    const chat = await this.getOrCreatePersonalChat(sId, rId);
    const chatId = chat.id;

    const senderUser = await userRepository.findById(sId);
    const content = (messageData.content || "").trim();
    const media = messageData.media || {};
    const mediaUrl = media.url || messageData.imageUrl || null;
    const mediaType = media.kind || (mediaUrl ? "image" : "text");

    const newMsgData = {
      chatId,
      senderId: sId,
      sender: sId,
      receiverId: rId,
      receiver: rId,
      senderName: senderUser?.name || "Student",
      senderAvatarUrl: senderUser?.avatarUrl || senderUser?.profileImage || "",
      content,
      type: mediaType,
      imageUrl: mediaUrl,
      fileUrl: mediaUrl,
      fileName: media.name || null,
      isRead: false,
      clientTempId: messageData.clientTempId || null,
      timestamp: getFieldValue().serverTimestamp(),
      createdAt: getFieldValue().serverTimestamp(),
    };

    const msgRef = await this.chatsCollection.doc(chatId).collection("messages").add(newMsgData);

    // Update parent conversation
    await this.chatsCollection.doc(chatId).set(
      {
        lastMessage: content || "[Media Attachment]",
        lastMessageTime: getFieldValue().serverTimestamp(),
        [`unreadCounts.${rId}`]: getFieldValue().increment(1),
      },
      { merge: true }
    );

    return normalizeMessage(newMsgData, msgRef.id);
  }

  async getPersonalMessages(userAId, userBId, limit = 50) {
    const a = userAId.toString();
    const b = userBId.toString();
    const chat = await this.getOrCreatePersonalChat(a, b);

    const msgsSnap = await this.chatsCollection
      .doc(chat.id)
      .collection("messages")
      .orderBy("timestamp", "asc")
      .limit(limit)
      .get();

    const messages = [];
    msgsSnap.forEach((doc) => {
      messages.push(normalizeMessage(doc.data(), doc.id));
    });

    return messages;
  }

  async markPersonalMessagesRead(userAId, currentUserId) {
    const chat = await this.getOrCreatePersonalChat(userAId, currentUserId);
    const uid = currentUserId.toString();

    await this.chatsCollection.doc(chat.id).set(
      {
        [`unreadCounts.${uid}`]: 0,
      },
      { merge: true }
    );
  }

  async sendCommunityMessage(roomId, senderId, messageData = {}) {
    const rId = (roomId || "global").toString();
    const sId = senderId.toString();
    const senderUser = await userRepository.findById(sId);

    const content = (messageData.content || "").trim();
    const media = messageData.media || {};
    const mediaUrl = media.url || messageData.imageUrl || null;
    const mediaType = media.kind || (mediaUrl ? "image" : "text");

    const roomRef = this.communityCollection.doc(rId);

    // Ensure room exists
    await roomRef.set(
      {
        id: rId,
        name: rId === "global" ? "Community" : rId,
        lastMessage: content || "[Media Attachment]",
        lastMessageTime: getFieldValue().serverTimestamp(),
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    const msgData = {
      chatId: rId,
      senderId: sId,
      sender: sId,
      senderName: senderUser?.name || "Student",
      senderAvatarUrl: senderUser?.avatarUrl || senderUser?.profileImage || "",
      content,
      type: mediaType,
      imageUrl: mediaUrl,
      fileUrl: mediaUrl,
      fileName: media.name || null,
      isRead: true,
      timestamp: getFieldValue().serverTimestamp(),
      createdAt: getFieldValue().serverTimestamp(),
    };

    const docRef = await roomRef.collection("messages").add(msgData);
    return normalizeMessage(msgData, docRef.id);
  }

  async getCommunityMessages(roomId, limit = 50) {
    const rId = (roomId || "global").toString();
    const msgsSnap = await this.communityCollection
      .doc(rId)
      .collection("messages")
      .orderBy("timestamp", "asc")
      .limit(limit)
      .get();

    const messages = [];
    msgsSnap.forEach((doc) => {
      messages.push(normalizeMessage(doc.data(), doc.id));
    });

    return messages;
  }

  async getUnreadCount(userId) {
    const uid = userId.toString();
    const snap = await this.chatsCollection.where("participants", "array-contains", uid).get();
    let count = 0;
    snap.forEach((doc) => {
      const data = doc.data();
      const unread = data.unreadCounts?.[uid] || 0;
      count += Number(unread);
    });
    return count;
  }
}

export const messageRepository = new MessageRepository();
export default messageRepository;
