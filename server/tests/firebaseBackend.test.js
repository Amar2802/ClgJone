import request from "supertest";
import { createMockFirestore, installFirebaseTestMocks } from "./helpers/mockFirebase.js";
import { _clearStatsCache } from "../controllers/statsController.js";

const mockDb = createMockFirestore();
const tokenMap = {
  "token-alice": {
    uid: "uid-alice",
    email: "alice@university.edu",
    name: "Alice",
    picture: "",
  },
  "token-bob": {
    uid: "uid-bob",
    email: "bob@university.edu",
    name: "Bob",
    picture: "",
  },
};

installFirebaseTestMocks(mockDb, tokenMap);

const { app, server } = await import("../server.js");

describe("Firebase & Firestore Backend Integration", () => {
  beforeEach(() => {
    mockDb._reset();
    _clearStatsCache();
  });

  afterAll(async () => {
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("rejects unauthenticated requests to protected endpoints", async () => {
    await request(app).get("/api/users/me").expect(401);
    await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer invalid-token")
      .expect(401);
  });

  it("creates and retrieves user profile via POST /api/auth/session and GET /api/users/me", async () => {
    const sessionRes = await request(app)
      .post("/api/auth/session")
      .set("Authorization", "Bearer token-alice")
      .send({ name: "Alice Student", phone: "9999999999" })
      .expect(201);

    expect(sessionRes.body.uid).toBe("uid-alice");
    expect(sessionRes.body._id).toBe("uid-alice");
    expect(sessionRes.body.email).toBe("alice@university.edu");
    expect(sessionRes.body.profileCompleted).toBe(false);

    // Calling session again does not duplicate or overwrite existing name
    const secondRes = await request(app)
      .post("/api/auth/session")
      .set("Authorization", "Bearer token-alice")
      .send({ name: "Different Name" })
      .expect(200);

    expect(secondRes.body.name).toBe("Alice Student");

    const meRes = await request(app)
      .get("/api/users/me")
      .set("Authorization", "Bearer token-alice")
      .expect(200);

    expect(meRes.body.uid).toBe("uid-alice");
  });

  it("updates profile, completes onboarding, and verifies stats", async () => {
    await request(app)
      .post("/api/auth/session")
      .set("Authorization", "Bearer token-alice")
      .send({ name: "Alice" })
      .expect(201);

    const updateRes = await request(app)
      .put("/api/profile")
      .set("Authorization", "Bearer token-alice")
      .send({
        college: "IIT Delhi",
        course: "B.Tech",
        year: "2nd Year",
        preferences: {
          sleepSchedule: "Early Bird",
          cleanlinessLevel: "Clean & Tidy",
          studyHabits: "Quiet",
          smokingPreference: "Non-Smoker",
        },
      })
      .expect(200);

    expect(updateRes.body.user.profileCompleted).toBe(true);
    expect(updateRes.body.user.profile.college).toBe("IIT Delhi");

    await request(app)
      .put("/api/profile/verify")
      .set("Authorization", "Bearer token-alice")
      .send({
        verificationMethod: "college-email",
        collegeEmail: "alice@iitd.ac.in",
      })
      .expect(200);

    const statsRes = await request(app).get("/api/stats?fresh=true").expect(200);
    expect(statsRes.body.verifiedStudents).toBe(1);
    expect(statsRes.body.activeCampuses).toBe(1);
  });

  it("handles connections, personal messages, communities, and events end-to-end", async () => {
    await request(app)
      .post("/api/auth/session")
      .set("Authorization", "Bearer token-alice")
      .send({ name: "Alice" });
    await request(app)
      .post("/api/auth/session")
      .set("Authorization", "Bearer token-bob")
      .send({ name: "Bob" });

    // Send & accept connection
    const connReq = await request(app)
      .post("/api/connections/request")
      .set("Authorization", "Bearer token-alice")
      .send({ recipientId: "uid-bob", message: "Hey!" })
      .expect(201);

    expect(connReq.body.status).toBe("pending");

    const connAccept = await request(app)
      .patch(`/api/connections/${connReq.body._id}`)
      .set("Authorization", "Bearer token-bob")
      .send({ status: "accepted" })
      .expect(200);

    expect(connAccept.body.status).toBe("accepted");

    // Personal messaging
    const msgRes = await request(app)
      .post("/api/messages")
      .set("Authorization", "Bearer token-alice")
      .send({ receiverId: "uid-bob", content: "Hello Bob!" })
      .expect(201);

    expect(msgRes.body.content).toBe("Hello Bob!");

    const logsRes = await request(app)
      .get("/api/messages/uid-bob")
      .set("Authorization", "Bearer token-alice")
      .expect(200);

    expect(logsRes.body).toHaveLength(1);
    expect(logsRes.body[0].content).toBe("Hello Bob!");

    // Community creation & join
    const commRes = await request(app)
      .post("/api/communities")
      .set("Authorization", "Bearer token-alice")
      .send({ name: "AI Builders", description: "Campus AI club", category: "General" })
      .expect(201);

    const commId = commRes.body.community._id;
    const joinRes = await request(app)
      .post(`/api/communities/${commId}/join`)
      .set("Authorization", "Bearer token-bob")
      .expect(200);
    // Join = request; Bob is not a member until Alice approves
    expect(joinRes.body.community.isMember).toBe(false);
    expect(joinRes.body.community.hasRequested).toBe(true);
    expect(joinRes.body.community.pendingRequests).toBeUndefined();

    await request(app)
      .post(`/api/communities/${commId}/messages`)
      .set("Authorization", "Bearer token-bob")
      .send({ content: "Too early" })
      .expect(403);
    await request(app)
      .get(`/api/communities/${commId}/messages`)
      .set("Authorization", "Bearer token-bob")
      .expect(403);
    // Only the creator can approve
    await request(app)
      .post(`/api/communities/${commId}/requests/uid-bob/approve`)
      .set("Authorization", "Bearer token-bob")
      .expect(403);

    const listRes = await request(app)
      .get("/api/communities")
      .set("Authorization", "Bearer token-alice")
      .expect(200);
    const mine = listRes.body.communities.find((c) => c._id === commId);
    expect(mine.pendingRequests.map((u) => u.uid || u._id)).toEqual(["uid-bob"]);
    expect(mine.joinRequests).toBeUndefined();

    const approveRes = await request(app)
      .post(`/api/communities/${commId}/requests/uid-bob/approve`)
      .set("Authorization", "Bearer token-alice")
      .expect(200);
    expect(approveRes.body.community.pendingRequests).toHaveLength(0);
    expect(approveRes.body.community.memberCount).toBe(2);

    await request(app)
      .post(`/api/communities/${commId}/messages`)
      .set("Authorization", "Bearer token-bob")
      .send({ content: "Excited to join!" })
      .expect(201);

    const commMsgs = await request(app)
      .get(`/api/communities/${commId}/messages`)
      .set("Authorization", "Bearer token-alice")
      .expect(200);

    expect(commMsgs.body).toHaveLength(1);
  });
});
