import { firestoreDb, admin } from "../config/firebaseAdmin.js";
import userRepository from "./userRepository.js";
import logger from "../utils/logger.js";

const getFieldValue = () => {
  return (
    admin?.firestore?.FieldValue ||
    admin?.default?.firestore?.FieldValue || {
      serverTimestamp: () => new Date(),
    }
  );
};

export const normalizeCommunity = (data = {}, docId = null) => {
  if (!data) return null;
  const id = docId || data.id || data._id;
  const members = Array.isArray(data.members) ? data.members : [];
  const createdAt = data.createdAt ? (data.createdAt.toDate ? data.createdAt.toDate() : new Date(data.createdAt)) : new Date();

  return {
    _id: id,
    id,
    name: data.name || "",
    description: data.description || "",
    category: data.category || "General",
    icon: data.icon || "groups",
    creator: data.creatorId || data.creator,
    creatorId: data.creatorId || data.creator,
    members,
    memberCount: data.memberCount || members.length || 1,
    rules: data.rules || "",
    lastMessage: data.lastMessage || "",
    lastMessageTime: data.lastMessageTime || null,
    createdAt,
    updatedAt: data.updatedAt ? (data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt)) : createdAt,
  };
};

class CommunityRepository {
  get collection() {
    return firestoreDb.collection("community_rooms");
  }

  async findById(id) {
    if (!id) return null;
    const docSnap = await this.collection.doc(id.toString()).get();
    if (!docSnap.exists) return null;
    const community = normalizeCommunity(docSnap.data(), docSnap.id);

    // Populate creator
    if (community.creator) {
      const creatorUser = await userRepository.findById(community.creator);
      community.creator = creatorUser || {
        _id: community.creator,
        id: community.creator,
        name: "Community Admin",
      };
    }

    return community;
  }

  async findAll() {
    const snap = await this.collection.get();
    const list = [];

    const userCache = new Map();
    const getUserCached = async (uid) => {
      if (!userCache.has(uid)) {
        const u = await userRepository.findById(uid);
        userCache.set(uid, u);
      }
      return userCache.get(uid);
    };

    for (const doc of snap.docs) {
      const comm = normalizeCommunity(doc.data(), doc.id);
      if (comm.creatorId) {
        comm.creator = (await getUserCached(comm.creatorId)) || {
          _id: comm.creatorId,
          id: comm.creatorId,
          name: "Community Admin",
        };
      }
      list.push(comm);
    }

    return list;
  }

  async create(data) {
    const id = data.id || `comm_${Date.now()}`;
    const members = Array.isArray(data.members) ? data.members : [data.creatorId || data.creator];

    const commData = {
      id,
      name: data.name.trim(),
      description: (data.description || "").trim(),
      category: data.category || "General",
      icon: data.icon || "groups",
      creatorId: (data.creatorId || data.creator).toString(),
      creator: (data.creatorId || data.creator).toString(),
      members,
      memberCount: members.length,
      rules: data.rules || "",
      createdAt: getFieldValue().serverTimestamp(),
      updatedAt: getFieldValue().serverTimestamp(),
    };

    await this.collection.doc(id).set(commData, { merge: true });
    return this.findById(id);
  }

  async update(id, updates = {}) {
    const strId = id.toString();
    const docRef = this.collection.doc(strId);
    const docSnap = await docRef.get();
    if (!docSnap.exists) return null;

    const toUpdate = {
      ...updates,
      updatedAt: getFieldValue().serverTimestamp(),
    };
    if (updates.members) {
      toUpdate.memberCount = updates.members.length;
    }

    await docRef.set(toUpdate, { merge: true });
    return this.findById(strId);
  }

  async addMember(communityId, userId) {
    const comm = await this.findById(communityId);
    if (!comm) return null;

    const uId = userId.toString();
    const members = new Set(comm.members.map((m) => m.toString()));
    members.add(uId);

    const membersArr = Array.from(members);
    await this.collection.doc(communityId.toString()).set(
      {
        members: membersArr,
        memberCount: membersArr.length,
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    return this.findById(communityId);
  }

  async removeMember(communityId, userId) {
    const comm = await this.findById(communityId);
    if (!comm) return null;

    const uId = userId.toString();
    const membersArr = comm.members.filter((m) => m.toString() !== uId);

    await this.collection.doc(communityId.toString()).set(
      {
        members: membersArr,
        memberCount: membersArr.length,
        updatedAt: getFieldValue().serverTimestamp(),
      },
      { merge: true }
    );

    return this.findById(communityId);
  }

  async count() {
    try {
      if (typeof this.collection.count === "function") {
        const snap = await this.collection.count().get();
        return snap.data().count;
      }
      const snap = await this.collection.get();
      return snap.size;
    } catch (err) {
      logger.warn(`Community count query fallback: ${err.message}`);
      return 0;
    }
  }

  async delete(id) {
    if (!id) return;
    await this.collection.doc(id.toString()).delete();
  }
}

export const communityRepository = new CommunityRepository();
export default communityRepository;
