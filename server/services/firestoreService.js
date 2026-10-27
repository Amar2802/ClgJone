import { firestoreDb, firebaseAuth, admin } from "../config/firebaseAdmin.js";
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

/**
 * Checks if Firestore is available and initialized on the server
 */
export const isFirestoreReady = () => {
  return Boolean(firestoreDb && typeof firestoreDb.collection === "function");
};

/**
 * Synchronize a user document to Firestore users/{uid}
 */
export const syncUserToFirestore = async (user, firebaseUid) => {
  if (!isFirestoreReady() || !user) return null;
  const uid = firebaseUid || user.firebaseUid || user.googleId || user._id?.toString();
  if (!uid) return null;

  try {
    const userRef = firestoreDb.collection("users").doc(uid);
    const firestoreData = {
      uid,
      email: (user.email || "").toLowerCase(),
      name: user.name || "",
      avatarUrl: user.profileImage || user.avatarUrl || "",
      bannerUrl: user.coverImage || user.bannerUrl || "",
      bio: user.bio || user.profile?.bio || "",
      college: user.college || user.profile?.college || "",
      branch: user.branch || user.profile?.branch || "",
      year: user.year || user.profile?.year || "",
      gender: user.gender || user.profile?.gender || "prefer_not_to_say",
      verificationStatus: user.verificationStatus || "not_verified",
      collegeIdImageUrl: user.collegeIdImageUrl || "",
      isLookingForRoommate: Array.isArray(user.accommodationIntent)
        ? user.accommodationIntent.includes("roommate")
        : Boolean(user.isLookingForRoommate),
      city: user.city || "",
      area: user.area || "",
      budgetMin: Number(user.budgetMin || 0),
      budgetMax: Number(user.budgetMax || 0),
      interestTags: Array.isArray(user.interests) ? user.interests : [],
      sleepSchedule: user.preferences?.sleepSchedule || "flexible",
      cleanlinessLevel: Number(user.preferences?.cleanlinessLevel || 3),
      smoking: user.preferences?.smokingPreference || "no",
      drinking: user.preferences?.drinkingPreference || "no",
      livesAlone: Boolean(user.livesAlone),
      preferredGender: user.preferences?.preferredRoommateGender || "any",
      profileCompleted: Boolean(user.profileCompleted),
      isActive: true,
      updatedAt: getFieldValue().serverTimestamp(),
    };

    await userRef.set(firestoreData, { merge: true });

    // Also sync roommate profile if looking for roommate
    if (firestoreData.isLookingForRoommate) {
      const roommateRef = firestoreDb.collection("roommate_profiles").doc(uid);
      const roommateData = {
        userId: uid,
        bio: firestoreData.bio,
        city: firestoreData.city,
        area: firestoreData.area,
        budgetMin: firestoreData.budgetMin,
        budgetMax: firestoreData.budgetMax,
        interestTags: firestoreData.interestTags,
        sleepSchedule: firestoreData.sleepSchedule,
        cleanlinessLevel: firestoreData.cleanlinessLevel,
        smoking: firestoreData.smoking,
        drinking: firestoreData.drinking,
        livesAlone: firestoreData.livesAlone,
        lookingForRoommate: true,
        preferredGender: firestoreData.preferredGender,
        userName: firestoreData.name,
        userCollege: firestoreData.college,
        userAvatarUrl: firestoreData.avatarUrl,
        userVerificationStatus: firestoreData.verificationStatus,
        userGender: firestoreData.gender,
        updatedAt: getFieldValue().serverTimestamp(),
      };
      await roommateRef.set(roommateData, { merge: true });
    }

    logger.info(`Synced user profile to Firestore for UID: ${uid}`);
    return firestoreData;
  } catch (error) {
    logger.warn(`Failed to sync user to Firestore: ${error.message}`);
    return null;
  }
};

/**
 * Synchronize a personal message into Firestore chats/{chatId}/messages
 */
export const syncPersonalMessageToFirestore = async (message, senderUser, receiverUser) => {
  if (!isFirestoreReady() || !message) return null;

  try {
    const senderUid = senderUser?.firebaseUid || senderUser?.googleId || senderUser?._id?.toString();
    const receiverUid = receiverUser?.firebaseUid || receiverUser?.googleId || receiverUser?._id?.toString();
    if (!senderUid || !receiverUid) return null;

    // Deterministically query or create the chat doc
    const chatsCol = firestoreDb.collection("chats");
    const existingChats = await chatsCol.where("participants", "array-contains", senderUid).get();
    let chatId = null;

    for (const doc of existingChats.docs) {
      const participants = doc.data().participants || [];
      if (participants.includes(receiverUid)) {
        chatId = doc.id;
        break;
      }
    }

    if (!chatId) {
      const newChat = await chatsCol.add({
        participants: [senderUid, receiverUid],
        lastMessage: message.content || "[Media]",
        lastMessageTime: getFieldValue().serverTimestamp(),
        unreadCounts: {
          [senderUid]: 0,
          [receiverUid]: 1,
        },
        createdAt: getFieldValue().serverTimestamp(),
      });
      chatId = newChat.id;
    } else {
      await chatsCol.doc(chatId).set(
        {
          lastMessage: message.content || "[Media]",
          lastMessageTime: getFieldValue().serverTimestamp(),
          [`unreadCounts.${receiverUid}`]: getFieldValue().increment(1),
        },
        { merge: true }
      );
    }

    // Add message to subcollection
    const msgRef = await chatsCol.doc(chatId).collection("messages").add({
      chatId,
      senderId: senderUid,
      senderName: senderUser.name || "Student",
      senderAvatarUrl: senderUser.profileImage || senderUser.avatarUrl || "",
      receiverId: receiverUid,
      content: message.content || "",
      timestamp: getFieldValue().serverTimestamp(),
      isRead: false,
      type: message.media?.kind === "image" ? "image" : (message.media?.mimeType?.includes("pdf") ? "pdf" : "text"),
      imageUrl: message.media?.url || message.imageUrl || null,
      fileUrl: message.media?.url || null,
      fileName: message.media?.name || null,
      isEdited: false,
      isDeleted: false,
    });

    // Mobile push notification trigger
    await firestoreDb.collection("personal_message_notifications").add({
      receiverId: receiverUid,
      senderId: senderUid,
      senderName: senderUser.name || "Student",
      preview: message.content || "Sent an attachment",
      createdAt: getFieldValue().serverTimestamp(),
    });

    return { chatId, messageId: msgRef.id };
  } catch (error) {
    logger.warn(`Failed to sync message to Firestore: ${error.message}`);
    return null;
  }
};

/**
 * Synchronize community message to Firestore community_rooms/{roomId}/messages
 */
export const syncCommunityMessageToFirestore = async (message, senderUser, roomId = "global") => {
  if (!isFirestoreReady() || !message) return null;

  try {
    const senderUid = senderUser?.firebaseUid || senderUser?.googleId || senderUser?._id?.toString();
    const roomRef = firestoreDb.collection("community_rooms").doc(roomId);

    await roomRef.set(
      {
        id: roomId,
        name: roomId === "global" ? "Community" : roomId,
        lastMessage: message.content || "[Media]",
        lastMessageTime: getFieldValue().serverTimestamp(),
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    const msgRef = await roomRef.collection("messages").add({
      chatId: roomId,
      senderId: senderUid || "unknown",
      senderName: senderUser?.name || "Student",
      senderAvatarUrl: senderUser?.profileImage || senderUser?.avatarUrl || "",
      content: message.content || "",
      timestamp: getFieldValue().serverTimestamp(),
      isRead: true,
      type: message.media?.kind === "image" ? "image" : (message.media?.mimeType?.includes("pdf") ? "pdf" : "text"),
      imageUrl: message.media?.url || message.imageUrl || null,
      fileUrl: message.media?.url || null,
      fileName: message.media?.name || null,
    });

    return { roomId, messageId: msgRef.id };
  } catch (error) {
    logger.warn(`Failed to sync community message to Firestore: ${error.message}`);
    return null;
  }
};

/**
 * Synchronize connection request to Firestore connection_requests
 */
export const syncConnectionToFirestore = async (connection, requesterUser, recipientUser) => {
  if (!isFirestoreReady() || !connection) return null;

  try {
    const fromUid = requesterUser?.firebaseUid || requesterUser?.googleId || requesterUser?._id?.toString();
    const toUid = recipientUser?.firebaseUid || recipientUser?.googleId || recipientUser?._id?.toString();
    if (!fromUid || !toUid) return null;

    const col = firestoreDb.collection("connection_requests");
    const querySnap = await col
      .where("fromUserId", "==", fromUid)
      .where("toUserId", "==", toUid)
      .get();

    let docRef;
    if (!querySnap.empty) {
      docRef = querySnap.docs[0].ref;
      await docRef.set(
        {
          status: connection.status,
          updatedAt: getFieldValue().serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      docRef = await col.add({
        fromUserId: fromUid,
        toUserId: toUid,
        status: connection.status,
        message: connection.message || "",
        createdAt: getFieldValue().serverTimestamp(),
        updatedAt: getFieldValue().serverTimestamp(),
      });
    }

    // If accepted, ensure 1:1 chat exists
    if (connection.status === "accepted") {
      const chatsCol = firestoreDb.collection("chats");
      const existing = await chatsCol.where("participants", "array-contains", fromUid).get();
      let exists = false;
      for (const d of existing.docs) {
        if ((d.data().participants || []).includes(toUid)) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        await chatsCol.add({
          participants: [fromUid, toUid],
          lastMessage: "",
          lastMessageTime: getFieldValue().serverTimestamp(),
          unreadCounts: { [fromUid]: 0, [toUid]: 0 },
          createdAt: getFieldValue().serverTimestamp(),
        });
      }
    }

    return docRef.id;
  } catch (error) {
    logger.warn(`Failed to sync connection request to Firestore: ${error.message}`);
    return null;
  }
};
