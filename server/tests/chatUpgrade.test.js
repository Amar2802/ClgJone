import request from "supertest";
import { createMockFirestore, installFirebaseTestMocks } from "./helpers/mockFirebase.js";

const mockDb = createMockFirestore();
const tokenMap = {
  "token-alice": { uid: "uid-alice", email: "alice@aktu.ac.in" },
  "token-bob": { uid: "uid-bob", email: "bob@aktu.ac.in" },
  "token-charlie": { uid: "uid-charlie", email: "charlie@aktu.ac.in" },
};

installFirebaseTestMocks(mockDb, tokenMap);

const { app, server } = await import("../server.js");

describe("Real-Time Chat Upgrade: Idempotency, Interactions, Safety & Community Polls", () => {
  beforeEach(async () => {
    mockDb._reset();
    await mockDb.collection("users").doc("uid-alice").set({
      uid: "uid-alice",
      name: "Alice",
      blockedUsers: [],
    });
    await mockDb.collection("users").doc("uid-bob").set({
      uid: "uid-bob",
      name: "Bob",
      blockedUsers: [],
    });
    await mockDb.collection("users").doc("uid-charlie").set({
      uid: "uid-charlie",
      name: "Charlie",
      blockedUsers: [],
    });
    await mockDb.collection("communities").doc("comm-1").set({
      name: "Coding Club",
      creator: "uid-alice",
      members: ["uid-alice", "uid-bob"],
    });
  });

  it("prevents duplicate messages on retry using clientTempId", async () => {
    const payload = { receiverId: "uid-bob", content: "Hello Bob!", clientTempId: "temp-123" };
    const first = await request(app)
      .post("/api/messages")
      .set("Authorization", "Bearer token-alice")
      .send(payload);
    expect(first.status).toBe(201);

    const retry = await request(app)
      .post("/api/messages")
      .set("Authorization", "Bearer token-alice")
      .send(payload);
    expect(retry.status).toBe(200);
    expect(retry.body._id).toBe(first.body._id);
  });

  it("blocks messaging when either user has blocked the other", async () => {
    await mockDb.collection("users").doc("uid-bob").update({ blockedUsers: ["uid-alice"] });

    const res = await request(app)
      .post("/api/messages")
      .set("Authorization", "Bearer token-alice")
      .send({ receiverId: "uid-bob", content: "Hi!" });
    expect(res.status).toBe(403);
  });

  it("supports reactions, pinning, editing, and deleting with ownership enforcement", async () => {
    const sent = await request(app)
      .post("/api/messages")
      .set("Authorization", "Bearer token-alice")
      .send({ receiverId: "uid-bob", content: "Original text" });
    const msgId = sent.body._id;

    // React toggle
    const react1 = await request(app)
      .post(`/api/messages/${msgId}/react`)
      .set("Authorization", "Bearer token-bob")
      .send({ emoji: "👍" });
    expect(react1.status).toBe(200);
    expect(react1.body.reactions["👍"]).toContain("uid-bob");

    // Non-sender cannot edit
    const bobEdit = await request(app)
      .patch(`/api/messages/${msgId}`)
      .set("Authorization", "Bearer token-bob")
      .send({ content: "Hacked" });
    expect(bobEdit.status).toBe(403);

    // Sender can edit
    const aliceEdit = await request(app)
      .patch(`/api/messages/${msgId}`)
      .set("Authorization", "Bearer token-alice")
      .send({ content: "Edited text" });
    expect(aliceEdit.status).toBe(200);
    expect(aliceEdit.body.isEdited).toBe(true);

    // Pin message
    const pinRes = await request(app)
      .patch(`/api/messages/${msgId}/pin`)
      .set("Authorization", "Bearer token-bob");
    expect(pinRes.status).toBe(200);
    expect(pinRes.body.isPinned).toBe(true);

    // Non-sender cannot delete for everyone
    const bobDeleteAll = await request(app)
      .delete(`/api/messages/item/${msgId}?mode=everyone`)
      .set("Authorization", "Bearer token-bob");
    expect(bobDeleteAll.status).toBe(403);

    // Sender can delete for everyone
    const aliceDeleteAll = await request(app)
      .delete(`/api/messages/item/${msgId}?mode=everyone`)
      .set("Authorization", "Bearer token-alice");
    expect(aliceDeleteAll.status).toBe(200);
    expect(aliceDeleteAll.body.message.isDeleted).toBe(true);
  });

  it("stores per-user conversation preferences (pin, archive, mute)", async () => {
    const putRes = await request(app)
      .put("/api/messages/preferences/personal:uid-bob")
      .set("Authorization", "Bearer token-alice")
      .send({ pinned: true, muted: true });
    expect(putRes.status).toBe(200);
    expect(putRes.body.preference.pinned).toBe(true);

    const getRes = await request(app)
      .get("/api/messages/preferences")
      .set("Authorization", "Bearer token-alice");
    expect(getRes.status).toBe(200);
    expect(getRes.body.preferences["personal:uid-bob"].muted).toBe(true);
  });

  it("enforces community membership on polls and announcements", async () => {
    // Non-member cannot create poll
    const nonMemberPoll = await request(app)
      .post("/api/communities/comm-1/polls")
      .set("Authorization", "Bearer token-charlie")
      .send({ question: "Meetup time?", options: ["5 PM", "7 PM"] });
    expect(nonMemberPoll.status).toBe(403);

    // Member creates poll and votes
    const memberPoll = await request(app)
      .post("/api/communities/comm-1/polls")
      .set("Authorization", "Bearer token-bob")
      .send({ question: "Meetup time?", options: ["5 PM", "7 PM"] });
    expect(memberPoll.status).toBe(201);
    const pollId = memberPoll.body.poll._id;

    const voteRes = await request(app)
      .post(`/api/communities/comm-1/polls/${pollId}/vote`)
      .set("Authorization", "Bearer token-alice")
      .send({ optionId: "opt_1" });
    expect(voteRes.status).toBe(200);
    expect(voteRes.body.poll.options[0].votes).toContain("uid-alice");

    // Creator can pin announcement
    const annRes = await request(app)
      .put("/api/communities/comm-1/announcement")
      .set("Authorization", "Bearer token-alice")
      .send({ announcement: "Hackathon orientation tomorrow at 4 PM!" });
    expect(annRes.status).toBe(200);
    expect(annRes.body.pinnedAnnouncement).toContain("Hackathon");
  });
});
