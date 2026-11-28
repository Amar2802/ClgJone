import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj, batchGetUsersMap, pickPublicUserSummary } from "../utils/firestoreHelpers.js";
import { buildMediaPayload } from "./messageController.js";
import logger from "../utils/logger.js";

export const createCommunity = async (req, res, next) => {
  try {
    const { name, description, category, icon } = req.body;
    if (!name || name.trim().length < 2) {
      res.status(400);
      throw new Error("Community name must be at least 2 characters");
    }

    const db = getFirestoreDb();
    const now = FieldValue.serverTimestamp();
    const ref = await db.collection("communities").add({
      name: name.trim(),
      description: description ? description.trim() : "",
      category: category || "General",
      icon: icon || "groups",
      creator: req.user.uid,
      members: [req.user.uid],
      createdAt: now,
      updatedAt: now,
    });

    const snap = await ref.get();
    const comm = docToObj(snap);
    const creatorSummary = pickPublicUserSummary(req.user);

    res.status(201).json({
      community: {
        ...comm,
        creator: creatorSummary,
        isMember: true,
        isCreator: true,
        memberCount: 1,
      },
      message: "Community created successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getCommunities = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("communities").orderBy("createdAt", "desc").get();
    const raw = snap.docs.map(docToObj);

    const creatorIds = raw.map((c) => c.creator).filter(Boolean);
    const usersMap = await batchGetUsersMap(creatorIds, db);
    const currentUserId = req.user.uid;

    const formatted = raw.map((comm) => {
      const members = Array.isArray(comm.members) ? comm.members : [];
      const creatorObj = usersMap.get(comm.creator);
      return {
        ...comm,
        creator: creatorObj ? pickPublicUserSummary(creatorObj) : { _id: comm.creator, uid: comm.creator },
        isMember: members.includes(currentUserId),
        isCreator: comm.creator === currentUserId,
        memberCount: members.length,
      };
    });

    res.json({ communities: formatted });
  } catch (error) {
    next(error);
  }
};

export const getCommunityById = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const doc = await db.collection("communities").doc(req.params.id).get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(doc);
    const memberIds = Array.isArray(comm.members) ? comm.members : [];
    const usersMap = await batchGetUsersMap([comm.creator, ...memberIds], db);
    const currentUserId = req.user.uid;

    const creatorObj = usersMap.get(comm.creator);
    const populatedMembers = memberIds
      .map((mId) => usersMap.get(mId))
      .filter(Boolean)
      .map(pickPublicUserSummary);

    res.json({
      community: {
        ...comm,
        creator: creatorObj ? pickPublicUserSummary(creatorObj) : { _id: comm.creator, uid: comm.creator },
        members: populatedMembers,
        isMember: memberIds.includes(currentUserId),
        isCreator: comm.creator === currentUserId,
        memberCount: memberIds.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const updateCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(doc);
    if (comm.creator !== req.user.uid) {
      res.status(403);
      throw new Error("Only the community creator can edit details");
    }

    const { name, description, category, icon } = req.body;
    const updates = { updatedAt: FieldValue.serverTimestamp() };
    if (name) updates.name = name.trim();
    if (description !== undefined) updates.description = description.trim();
    if (category) updates.category = category;
    if (icon) updates.icon = icon;

    await commRef.update(updates);
    const updatedSnap = await commRef.get();
    const updated = docToObj(updatedSnap);
    const members = Array.isArray(updated.members) ? updated.members : [];

    res.json({
      community: {
        ...updated,
        creator: pickPublicUserSummary(req.user),
        isMember: members.includes(req.user.uid),
        isCreator: true,
        memberCount: members.length,
      },
      message: "Community updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(doc);
    if (comm.creator !== req.user.uid) {
      res.status(403);
      throw new Error("Only the community creator can delete this community");
    }

    const [, msgSnap] = await Promise.all([
      commRef.delete(),
      db
        .collection("messages")
        .where("chatType", "==", "community")
        .where("roomId", "==", req.params.id)
        .get(),
    ]);

    if (!msgSnap.empty) {
      const batch = db.batch();
      msgSnap.docs.forEach((mDoc) => batch.delete(mDoc.ref));
      await batch.commit();
    }

    res.json({ message: "Community deleted successfully" });
  } catch (error) {
    next(error);
  }
};

export const joinCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    await commRef.update({
      members: FieldValue.arrayUnion(req.user.uid),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedSnap = await commRef.get();
    const updated = docToObj(updatedSnap);
    const usersMap = await batchGetUsersMap([updated.creator], db);
    const creatorObj = usersMap.get(updated.creator);
    const members = Array.isArray(updated.members) ? updated.members : [];

    res.json({
      community: {
        ...updated,
        creator: creatorObj ? pickPublicUserSummary(creatorObj) : { _id: updated.creator, uid: updated.creator },
        isMember: true,
        isCreator: updated.creator === req.user.uid,
        memberCount: members.length,
      },
      message: "Joined community successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const leaveCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    await commRef.update({
      members: FieldValue.arrayRemove(req.user.uid),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const updatedSnap = await commRef.get();
    const updated = docToObj(updatedSnap);
    const usersMap = await batchGetUsersMap([updated.creator], db);
    const creatorObj = usersMap.get(updated.creator);
    const members = Array.isArray(updated.members) ? updated.members : [];

    res.json({
      community: {
        ...updated,
        creator: creatorObj ? pickPublicUserSummary(creatorObj) : { _id: updated.creator, uid: updated.creator },
        isMember: false,
        isCreator: updated.creator === req.user.uid,
        memberCount: members.length,
      },
      message: "Left community successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getCommunityMessages = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commDoc = await db.collection("communities").doc(req.params.id).get();
    if (!commDoc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const snap = await db
      .collection("messages")
      .where("chatType", "==", "community")
      .where("roomId", "==", req.params.id)
      .get();

    let messages = snap.docs.map(docToObj);
    if (req.query.before) {
      const beforeMs = new Date(req.query.before).getTime();
      messages = messages.filter((m) => new Date(m.createdAt).getTime() < beforeMs);
    }

    messages.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

    const limit = parseInt(req.query.limit, 10);
    if (!isNaN(limit) && limit > 0) {
      messages = messages.slice(-limit);
    }

    const senderIds = messages.map((m) => m.sender).filter(Boolean);
    const usersMap = await batchGetUsersMap(senderIds, db);

    const populated = messages.map((m) => {
      const s = usersMap.get(m.sender);
      return {
        ...m,
        sender: s
          ? { _id: s.uid, uid: s.uid, name: s.name, profileImage: s.profileImage || s.photoURL || "" }
          : { _id: m.sender, uid: m.sender, name: "Student", profileImage: "" },
      };
    });

    res.json(populated);
  } catch (error) {
    next(error);
  }
};

export const sendCommunityMessageFromCommunityRoute = async (req, res, next) => {
  const startTime = Date.now();
  try {
    const { content, imageUrl, media } = req.body;
    const clientTempId = req.body.clientTempId || req.body.tempId;
    const senderId = req.user.uid;

    const trimmedContent = typeof content === "string" ? content.trim() : "";
    const normalizedMedia = buildMediaPayload(
      media || (imageUrl ? { url: imageUrl, kind: "image" } : undefined)
    );

    if (!trimmedContent && !normalizedMedia) {
      res.status(400);
      throw new Error("Message content or media is required");
    }

    const db = getFirestoreDb();
    const commDoc = await db.collection("communities").doc(req.params.id).get();
    if (!commDoc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(commDoc);
    const members = Array.isArray(comm.members) ? comm.members : [];
    if (!members.includes(senderId)) {
      res.status(403);
      throw new Error("You must join this community to send messages");
    }

    const targetRoomId = comm._id;

    if (clientTempId) {
      const existingSnap = await db
        .collection("messages")
        .where("sender", "==", senderId)
        .where("clientTempId", "==", clientTempId)
        .limit(1)
        .get();

      if (!existingSnap.empty) {
        const existing = docToObj(existingSnap.docs[0]);
        return res.status(200).json({
          ...existing,
          sender: {
            _id: senderId,
            uid: senderId,
            name: req.user.name,
            profileImage: req.user.profileImage || req.user.photoURL || "",
          },
        });
      }
    }

    const now = FieldValue.serverTimestamp();
    const msgRef = await db.collection("messages").add({
      chatType: "community",
      chatId: targetRoomId,
      roomId: targetRoomId,
      sender: senderId,
      content: trimmedContent,
      imageUrl: normalizedMedia?.url || imageUrl || "",
      media: normalizedMedia || null,
      readBy: [senderId],
      isRead: false,
      clientTempId: clientTempId || null,
      createdAt: now,
      updatedAt: now,
    });

    const createdSnap = await msgRef.get();
    const populated = {
      ...docToObj(createdSnap),
      sender: {
        _id: senderId,
        uid: senderId,
        name: req.user.name,
        profileImage: req.user.profileImage || req.user.photoURL || "",
      },
    };

    const io = req.app.get("io");
    if (io) {
      io.to(`community:${targetRoomId}`).emit("community_message", populated);
      logger.info(
        `Community message emitted to room ${targetRoomId} by ${senderId} [${Date.now() - startTime}ms]`
      );
    }

    res.status(201).json(populated);
  } catch (error) {
    next(error);
  }
};
