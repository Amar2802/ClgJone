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

const asList = (v) => (Array.isArray(v) ? v : []);

/**
 * Shape a community for the website. The list of people waiting to join
 * (joinRequests) is only shown to the creator, as pendingRequests.
 */
const shapeCommunity = (comm, currentUserId, usersMap) => {
  const { joinRequests, ...rest } = comm;
  const members = asList(comm.members);
  const requests = asList(joinRequests);
  const isCreator = comm.creator === currentUserId;
  const creatorObj = usersMap.get(comm.creator);
  return {
    ...rest,
    creator: creatorObj ? pickPublicUserSummary(creatorObj) : { _id: comm.creator, uid: comm.creator },
    isMember: members.includes(currentUserId),
    hasRequested: requests.includes(currentUserId),
    isCreator,
    memberCount: members.length,
    ...(isCreator
      ? {
          pendingRequests: requests.map((id) => {
            const u = usersMap.get(id);
            return u ? pickPublicUserSummary(u) : { _id: id, uid: id, name: "Student" };
          }),
        }
      : {}),
  };
};

/** In-app notification (users/{uid}/notifications) - the mobile app shows these too. */
const notifyUser = async (db, uid, title, body, link = "/communities") => {
  try {
    await db.collection(`users/${uid}/notifications`).add({
      title,
      body,
      type: "community",
      link,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (e) {
    logger.warn(`Community notification to ${uid} failed: ${e.message}`);
  }
};

const loadCommunityForCreator = async (req, res, db) => {
  const commRef = db.collection("communities").doc(req.params.id);
  const doc = await commRef.get();
  if (!doc.exists) {
    res.status(404);
    throw new Error("Community not found");
  }
  const comm = docToObj(doc);
  if (comm.creator !== req.user.uid) {
    res.status(403);
    throw new Error("Only the community creator can handle join requests");
  }
  return { commRef, comm };
};

const respondWithCommunity = async (res, db, commRef, currentUserId, message) => {
  const updated = docToObj(await commRef.get());
  const usersMap = await batchGetUsersMap([updated.creator, ...asList(updated.joinRequests)], db);
  res.json({ community: shapeCommunity(updated, currentUserId, usersMap), message });
};

export const getCommunities = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("communities").orderBy("createdAt", "desc").get();
    const raw = snap.docs.map(docToObj);
    const currentUserId = req.user.uid;

    const userIds = raw.flatMap((c) => [
      c.creator,
      ...(c.creator === currentUserId ? asList(c.joinRequests) : []),
    ]).filter(Boolean);
    const usersMap = await batchGetUsersMap(userIds, db);

    const formatted = raw.map((comm) => shapeCommunity(comm, currentUserId, usersMap));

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
    const memberIds = asList(comm.members);
    const currentUserId = req.user.uid;
    const requestIds = comm.creator === currentUserId ? asList(comm.joinRequests) : [];
    const usersMap = await batchGetUsersMap([comm.creator, ...memberIds, ...requestIds], db);

    const populatedMembers = memberIds
      .map((mId) => usersMap.get(mId))
      .filter(Boolean)
      .map(pickPublicUserSummary);

    res.json({
      community: {
        ...shapeCommunity(comm, currentUserId, usersMap),
        members: populatedMembers,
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

/**
 * "Join" now sends a join request. The creator approves it (see below).
 * Members/creator get the community back unchanged.
 */
export const joinCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(doc);
    const uid = req.user.uid;
    if (asList(comm.members).includes(uid) || comm.creator === uid) {
      return respondWithCommunity(res, db, commRef, uid, "You are already a member");
    }
    if (asList(comm.joinRequests).includes(uid)) {
      return respondWithCommunity(res, db, commRef, uid, "Join request already sent");
    }

    await commRef.update({
      joinRequests: FieldValue.arrayUnion(uid),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (comm.creator) {
      await notifyUser(
        db,
        comm.creator,
        "New join request",
        `${req.user.name || "A student"} wants to join ${comm.name}.`
      );
    }

    await respondWithCommunity(res, db, commRef, uid, "Join request sent");
  } catch (error) {
    next(error);
  }
};

/** Leave a community, or cancel my pending join request. */
export const leaveCommunity = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commRef = db.collection("communities").doc(req.params.id);
    const doc = await commRef.get();
    if (!doc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }

    const comm = docToObj(doc);
    if (comm.creator === req.user.uid) {
      res.status(400);
      throw new Error("The creator cannot leave their own community");
    }

    const wasMember = asList(comm.members).includes(req.user.uid);
    await commRef.update({
      members: FieldValue.arrayRemove(req.user.uid),
      joinRequests: FieldValue.arrayRemove(req.user.uid),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await respondWithCommunity(
      res,
      db,
      commRef,
      req.user.uid,
      wasMember ? "Left community successfully" : "Join request cancelled"
    );
  } catch (error) {
    next(error);
  }
};

/** Creator approves a join request: the user becomes a member. */
export const approveJoinRequest = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const { commRef, comm } = await loadCommunityForCreator(req, res, db);
    const { userId } = req.params;
    if (!asList(comm.joinRequests).includes(userId)) {
      res.status(404);
      throw new Error("No pending join request from this user");
    }

    await commRef.update({
      joinRequests: FieldValue.arrayRemove(userId),
      members: FieldValue.arrayUnion(userId),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await notifyUser(db, userId, "Join request approved", `You are now a member of ${comm.name}.`, "/chat?mode=community");

    await respondWithCommunity(res, db, commRef, req.user.uid, "Join request approved");
  } catch (error) {
    next(error);
  }
};

/** Creator rejects a join request. */
export const rejectJoinRequest = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const { commRef, comm } = await loadCommunityForCreator(req, res, db);
    const { userId } = req.params;
    if (!asList(comm.joinRequests).includes(userId)) {
      res.status(404);
      throw new Error("No pending join request from this user");
    }

    await commRef.update({
      joinRequests: FieldValue.arrayRemove(userId),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await respondWithCommunity(res, db, commRef, req.user.uid, "Join request rejected");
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

    const commData = docToObj(commDoc);
    if (!asList(commData.members).includes(req.user.uid) && commData.creator !== req.user.uid) {
      res.status(403);
      throw new Error("Join this community to see its messages");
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

export const pinCommunityAnnouncement = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const { commRef, comm } = await loadCommunityForCreator(req, res, db);
    const announcement = typeof req.body?.announcement === "string" ? req.body.announcement.trim().slice(0, 600) : "";
    await commRef.update({
      pinnedAnnouncement: announcement || null,
      announcementUpdatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const io = req.app.get("io");
    if (io) {
      io.to(`community:${comm._id}`).emit("community_announcement", {
        communityId: comm._id,
        pinnedAnnouncement: announcement || null,
      });
    }
    res.json({ communityId: comm._id, pinnedAnnouncement: announcement || null });
  } catch (error) {
    next(error);
  }
};

export const getCommunityPolls = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commDoc = await db.collection("communities").doc(req.params.id).get();
    if (!commDoc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }
    const comm = docToObj(commDoc);
    if (!asList(comm.members).includes(req.user.uid) && comm.creator !== req.user.uid) {
      res.status(403);
      throw new Error("Join this community to view polls");
    }
    const snap = await db.collection("community_polls").where("communityId", "==", req.params.id).get();
    const polls = snap.docs.map(docToObj).sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ polls });
  } catch (error) {
    next(error);
  }
};

export const createCommunityPoll = async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const commDoc = await db.collection("communities").doc(req.params.id).get();
    if (!commDoc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }
    const comm = docToObj(commDoc);
    if (!asList(comm.members).includes(req.user.uid) && comm.creator !== req.user.uid) {
      res.status(403);
      throw new Error("Join this community to create a poll");
    }
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const options = rawOptions
      .map((o) => (typeof o === "string" ? o.trim() : ""))
      .filter(Boolean)
      .slice(0, 6)
      .map((text, idx) => ({ id: `opt_${idx + 1}`, text, votes: [] }));

    if (!question || options.length < 2) {
      res.status(400);
      throw new Error("Poll requires a question and at least 2 options");
    }

    const now = FieldValue.serverTimestamp();
    const ref = await db.collection("community_polls").add({
      communityId: req.params.id,
      creatorId: req.user.uid,
      creatorName: req.user.name || "Student",
      question: question.slice(0, 240),
      options,
      createdAt: now,
      updatedAt: now,
    });
    const poll = docToObj(await ref.get());
    const io = req.app.get("io");
    if (io) {
      io.to(`community:${req.params.id}`).emit("community_poll", poll);
    }
    res.status(201).json({ poll });
  } catch (error) {
    next(error);
  }
};

export const voteCommunityPoll = async (req, res, next) => {
  try {
    const { id, pollId } = req.params;
    const { optionId } = req.body || {};
    const uid = req.user.uid;
    const db = getFirestoreDb();
    const commDoc = await db.collection("communities").doc(id).get();
    if (!commDoc.exists) {
      res.status(404);
      throw new Error("Community not found");
    }
    const comm = docToObj(commDoc);
    if (!asList(comm.members).includes(uid) && comm.creator !== uid) {
      res.status(403);
      throw new Error("Join this community to vote");
    }

    const pollRef = db.collection("community_polls").doc(pollId);
    const pollSnap = await pollRef.get();
    if (!pollSnap.exists || pollSnap.data()?.communityId !== id) {
      res.status(404);
      throw new Error("Poll not found");
    }
    const poll = docToObj(pollSnap);
    const nextOptions = (poll.options || []).map((opt) => {
      const votes = Array.isArray(opt.votes) ? opt.votes.filter((v) => v !== uid) : [];
      if (opt.id === optionId) votes.push(uid);
      return { ...opt, votes };
    });

    await pollRef.update({ options: nextOptions, updatedAt: FieldValue.serverTimestamp() });
    const updated = docToObj(await pollRef.get());
    const io = req.app.get("io");
    if (io) {
      io.to(`community:${id}`).emit("community_poll", updated);
    }
    res.json({ poll: updated });
  } catch (error) {
    next(error);
  }
};
