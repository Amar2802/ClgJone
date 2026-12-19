import request from "supertest";
import { createMockFirestore, installFirebaseTestMocks } from "./helpers/mockFirebase.js";

const mockDb = createMockFirestore();
const tokenMap = {
  "token-alice": { uid: "uid-alice", email: "alice@aktu.ac.in" },
  "token-bob": { uid: "uid-bob", email: "bob@aktu.ac.in" },
};

installFirebaseTestMocks(mockDb, tokenMap);

const { app, server } = await import("../server.js");
const {
  findCompatibleRoommates,
  explainRoommateCompatibility,
  compareRoommates,
  searchCommunities,
  getUpcomingEvents,
  getRegisteredEvents,
  getProfileCompletion,
  getPendingConnections,
  getSavedProfiles,
  proposePlatformAction,
} = await import("../services/fluxTools.js");
const { calculateCompatibility, extractRoommateFiltersFromQuery } = await import("../services/compatibilityService.js");
const { isValidPdfBuffer, chunkDocumentPages, uploadAndIndexDocument, retrieveRelevantChunks, deleteUserDocument } =
  await import("../services/aiDocumentService.js");

const seedUsers = async () => {
  await mockDb.collection("users").doc("uid-alice").set({
    uid: "uid-alice",
    name: "Alice Sharma",
    email: "alice@aktu.ac.in",
    profile: { college: "AKTU Lucknow", course: "B.Tech", branch: "CSE", year: "3" },
    preferences: {
      budgetRange: "₹5000 - ₹7500",
      sleepSchedule: "Early Bird",
      cleanlinessLevel: "Clean & Tidy",
      dietaryPreference: "Vegetarian",
    },
    interests: ["Coding", "AI"],
    savedProfiles: ["uid-charlie"],
    blockedUsers: ["uid-blocked"],
    verificationStatus: "verified",
  });

  await mockDb.collection("users").doc("uid-charlie").set({
    uid: "uid-charlie",
    name: "Charlie Verma",
    profile: { college: "AKTU Lucknow", course: "B.Tech", year: "3" },
    preferences: {
      budgetRange: "₹5500 - ₹7000",
      sleepSchedule: "Early Bird",
      cleanlinessLevel: "Clean & Tidy",
      dietaryPreference: "Vegetarian",
    },
    interests: ["Coding"],
    verificationStatus: "verified",
    privacySettings: { publicProfileVisibility: true },
  });

  await mockDb.collection("users").doc("uid-private").set({
    uid: "uid-private",
    name: "Private Student",
    profile: { college: "AKTU Lucknow" },
    preferences: { budgetRange: "₹5000" },
    privacySettings: { publicProfileVisibility: false },
  });

  await mockDb.collection("users").doc("uid-blocked").set({
    uid: "uid-blocked",
    name: "Blocked Student",
    profile: { college: "AKTU Lucknow" },
    preferences: { budgetRange: "₹5000" },
  });
};

describe("Flux AI Upgrade: Roommates, Campus Tools, RAG, Auth & Persistence", () => {
  beforeEach(async () => {
    mockDb._reset();
    await seedUsers();
  });

  it("rejects unauthenticated requests to AI endpoints", async () => {
    const res = await request(app).get("/api/ai/conversations");
    expect(res.status).toBe(401);
  });

  it("extracts natural language roommate filters accurately", () => {
    const filters = extractRoommateFiltersFromQuery(
      "Find top 5 vegetarian verified roommates from my college under ₹7,000",
      { profile: { college: "AKTU Lucknow" } }
    );
    expect(filters.maxBudget).toBe(7000);
    expect(filters.dietaryPreference).toBe("veg");
    expect(filters.verifiedOnly).toBe(true);
    expect(filters.college).toBe("AKTU Lucknow");
    expect(filters.limit).toBe(5);
  });

  it("finds compatible roommates from real Firestore data while respecting privacy and blocks", async () => {
    const aliceSnap = await mockDb.collection("users").doc("uid-alice").get();
    const alice = { uid: "uid-alice", ...aliceSnap.data() };

    const res = await findCompatibleRoommates({ max_budget: 7000, verified_only: true }, { user: alice });
    expect(res.count).toBe(1);
    expect(res.roommateCards[0].uid).toBe("uid-charlie");
    expect(res.roommateCards[0].compatibilityScore).toBeGreaterThanOrEqual(80);

    // Private and blocked users must never appear
    const ids = res.roommateCards.map((c) => c.uid);
    expect(ids).not.toContain("uid-private");
    expect(ids).not.toContain("uid-blocked");
  });

  it("explains compatibility and compares saved roommates", async () => {
    const aliceSnap = await mockDb.collection("users").doc("uid-alice").get();
    const alice = { uid: "uid-alice", ...aliceSnap.data() };

    const explain = await explainRoommateCompatibility({ target_user_id: "uid-charlie" }, { user: alice });
    expect(explain.found).toBe(true);
    expect(explain.score).toBeGreaterThan(70);
    expect(explain.matchingTraits.length).toBeGreaterThan(0);

    const compare = await compareRoommates({}, { user: alice });
    expect(compare.count).toBe(1);
    expect(compare.roommateCards[0].name).toBe("Charlie Verma");

    const saved = await getSavedProfiles({}, { user: alice });
    expect(saved.count).toBe(1);
  });

  it("handles campus intelligence tools (communities, events, profile completion, pending connections)", async () => {
    const aliceSnap = await mockDb.collection("users").doc("uid-alice").get();
    const alice = { uid: "uid-alice", ...aliceSnap.data() };

    await mockDb.collection("communities").doc("comm-1").set({
      name: "AI & Coding Club",
      category: "Coding",
      description: "DSA and ML discussions",
      members: ["uid-alice"],
    });

    await mockDb.collection("events").doc("ev-1").set({
      title: "Campus Hackathon 2026",
      college: "AKTU Lucknow",
      date: new Date(Date.now() + 86400000).toISOString(),
      location: "Auditorium",
      attendees: ["uid-alice"],
    });

    await mockDb.collection("connection_requests").doc("req-1").set({
      fromUserId: "uid-charlie",
      toUserId: "uid-alice",
      status: "pending",
    });

    const comms = await searchCommunities({ keyword: "coding" }, { user: alice });
    expect(comms.count).toBe(1);

    const upcoming = await getUpcomingEvents({ college_only: true }, { user: alice });
    expect(upcoming.count).toBe(1);

    const registered = await getRegisteredEvents({}, { user: alice });
    expect(registered.count).toBe(1);

    const profile = await getProfileCompletion({}, { user: alice });
    expect(profile.completionPercentage).toBeGreaterThan(0);

    const pending = await getPendingConnections({}, { user: alice });
    expect(pending.incomingCount).toBe(1);
  });

  it("requires explicit user confirmation before executing AI platform actions", async () => {
    const aliceSnap = await mockDb.collection("users").doc("uid-alice").get();
    const alice = { uid: "uid-alice", ...aliceSnap.data() };

    const proposal = await proposePlatformAction(
      { action_type: "save_profile", target_id: "uid-bob", label: "Save Bob" },
      { user: alice }
    );
    expect(proposal.requiresConfirmation).toBe(true);
    expect(proposal.pendingAction.targetId).toBe("uid-bob");

    // Not saved yet until confirmed
    const beforeSnap = await mockDb.collection("users").doc("uid-alice").get();
    expect(beforeSnap.data().savedProfiles).not.toContain("uid-bob");

    const confirmRes = await request(app)
      .post("/api/ai/confirm-action")
      .set("Authorization", "Bearer token-alice")
      .send({ actionType: "save_profile", targetId: "uid-bob" });
    expect(confirmRes.status).toBe(200);

    const afterSnap = await mockDb.collection("users").doc("uid-alice").get();
    expect(afterSnap.data().savedProfiles).toContain("uid-bob");
  });

  it("manages persistent AI conversations (create, rename, pin, search, delete)", async () => {
    const createRes = await request(app)
      .post("/api/ai/conversations")
      .set("Authorization", "Bearer token-alice")
      .send({ title: "DBMS Revision" });
    expect(createRes.status).toBe(201);
    const convId = createRes.body.conversation._id;

    const patchRes = await request(app)
      .patch(`/api/ai/conversations/${convId}`)
      .set("Authorization", "Bearer token-alice")
      .send({ title: "DBMS Unit 3", pinned: true });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.conversation.pinned).toBe(true);

    // Bob cannot access Alice's conversation
    const bobRead = await request(app)
      .get(`/api/ai/conversations/${convId}/messages`)
      .set("Authorization", "Bearer token-bob");
    expect(bobRead.status).toBe(404);

    const delRes = await request(app)
      .delete(`/api/ai/conversations/${convId}`)
      .set("Authorization", "Bearer token-alice");
    expect(delRes.status).toBe(200);
  });

  it("validates, isolates, retrieves, and deletes PDF documents cleanly", async () => {
    expect(isValidPdfBuffer(Buffer.from("not-a-pdf"))).toBe(false);
    const fakePdf = Buffer.from("%PDF-1.4\n1 0 obj\n(Normalization reduces redundancy in DBMS tables.) Tj\n%%EOF");
    expect(isValidPdfBuffer(fakePdf)).toBe(true);

    const chunks = chunkDocumentPages([{ pageNumber: 1, text: "Normalization reduces redundancy in DBMS tables. ".repeat(3) }]);
    expect(chunks.length).toBeGreaterThan(0);

    const doc = await uploadAndIndexDocument({
      userId: "uid-alice",
      fileName: "dbms-notes.pdf",
      buffer: fakePdf,
    });
    expect(doc.userId).toBe("uid-alice");

    // Alice retrieves her chunk; Bob gets nothing (strict isolation)
    const aliceHits = await retrieveRelevantChunks({ userId: "uid-alice", query: "redundancy DBMS" });
    expect(aliceHits.length).toBeGreaterThan(0);
    const bobHits = await retrieveRelevantChunks({ userId: "uid-bob", query: "redundancy DBMS" });
    expect(bobHits.length).toBe(0);

    // Deleting document removes its chunks too
    const del = await deleteUserDocument("uid-alice", doc._id);
    expect(del.deleted).toBe(true);
    expect(del.removedChunks).toBeGreaterThan(0);
  });
});
