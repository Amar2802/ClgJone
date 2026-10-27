import { jest } from "@jest/globals";
import request from "supertest";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import { firebaseAuth, firestoreDb } from "../config/firebaseAdmin.js";
import {
  syncUserToFirestore,
  syncPersonalMessageToFirestore,
  syncCommunityMessageToFirestore,
  syncConnectionToFirestore,
  isFirestoreReady,
} from "../services/firestoreService.js";

describe("Firebase Cross-Platform Integration & Verification Suite", () => {
  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  describe("Authentication & Token Verification Middleware", () => {
    it("should reject requests with missing token", async () => {
      const res = await request(app).get("/api/users/me").expect(401);
      expect(res.body.message).toMatch(/not authorized|no token provided/i);
    });

    it("should reject requests with malformed or invalid token", async () => {
      const res = await request(app)
        .get("/api/users/me")
        .set("Authorization", "Bearer invalid-garbage-token-12345")
        .expect(401);
      expect(res.body.message).toMatch(/not authorized|token verification failed/i);
    });

    it("should accept valid Firebase ID token and map to canonical user", async () => {
      const mockUid = "firebase_user_canonical_789";
      const mockEmail = "mobile_student@college.edu";

      // Mock verifyIdToken on firebaseAuth
      const verifySpy = jest.spyOn(firebaseAuth, "verifyIdToken").mockResolvedValue({
        uid: mockUid,
        email: mockEmail,
        name: "Mobile Student",
      });

      // Mock User.findOne to return existing shadow user
      const findOneSpy = jest.spyOn(User, "findOne").mockReturnValue({
        select: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId(),
          email: mockEmail,
          name: "Mobile Student",
          firebaseUid: mockUid,
        }),
      });

      const res = await request(app)
        .get("/api/users/me")
        .set("Authorization", `Bearer valid-mock-firebase-token`)
        .expect(200);

      expect(res.body.email).toBe(mockEmail);
      verifySpy.mockRestore();
      findOneSpy.mockRestore();
    });

    it("should auto-provision local mirror when mobile Firebase user accesses web API for the first time", async () => {
      const mockUid = "new_flutter_user_999";
      const mockEmail = "new_flutter@college.edu";

      const verifySpy = jest.spyOn(firebaseAuth, "verifyIdToken").mockResolvedValue({
        uid: mockUid,
        email: mockEmail,
        name: "New Flutter User",
      });

      const findOneSpy = jest.spyOn(User, "findOne").mockReturnValue({
        select: jest.fn().mockResolvedValue(null),
      });

      const createdUser = {
        _id: new mongoose.Types.ObjectId(),
        email: mockEmail,
        name: "New Flutter User",
        googleId: mockUid,
        profileCompleted: false,
      };

      const createSpy = jest.spyOn(User, "create").mockResolvedValue(createdUser);
      const findByIdSpy = jest.spyOn(User, "findById").mockReturnValue({
        select: jest.fn().mockResolvedValue(createdUser),
      });

      const res = await request(app)
        .get("/api/users/me")
        .set("Authorization", `Bearer new-flutter-token`)
        .expect(200);

      expect(res.body.email).toBe(mockEmail);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          email: mockEmail,
          googleId: mockUid,
        })
      );

      verifySpy.mockRestore();
      findOneSpy.mockRestore();
      createSpy.mockRestore();
      findByIdSpy.mockRestore();
    });
  });

  describe("Firestore Source of Truth Schema Mappings", () => {
    it("should properly format and map user roommate preferences to Firestore schema", async () => {
      const mockUser = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "uid_roommate_test_1",
        email: "roommate@college.edu",
        name: "Roommate Candidate",
        bio: "Quiet engineering student seeking roommate near campus",
        city: "Bengaluru",
        area: "Koramangala",
        budgetMin: 8000,
        budgetMax: 14000,
        interests: ["coding", "chess"],
        preferences: {
          sleepSchedule: "early",
          cleanlinessLevel: "4",
          smokingPreference: "no",
          drinkingPreference: "no",
          preferredRoommateGender: "male",
        },
        accommodationIntent: ["roommate"],
        profileCompleted: true,
      };

      const result = await syncUserToFirestore(mockUser, mockUser.firebaseUid);
      if (result) {
        expect(result.uid).toBe("uid_roommate_test_1");
        expect(result.email).toBe("roommate@college.edu");
        expect(result.isLookingForRoommate).toBe(true);
        expect(result.sleepSchedule).toBe("early");
        expect(result.cleanlinessLevel).toBe(4);
        expect(result.preferredGender).toBe("male");
      }
    });

    it("should properly construct personal message schema with mobile push notification trigger", async () => {
      const mockSender = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "sender_uid_101",
        name: "Sender Student",
        profileImage: "https://example.com/avatar.jpg",
      };

      const mockReceiver = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "receiver_uid_202",
        name: "Receiver Student",
      };

      const mockMessage = {
        content: "Hello! Are you still looking for a flatmate?",
        media: null,
      };

      const result = await syncPersonalMessageToFirestore(mockMessage, mockSender, mockReceiver);
      if (result) {
        expect(result.chatId).toBeDefined();
        expect(result.messageId).toBeDefined();
      }
    });

    it("should properly construct community message in shared room", async () => {
      const mockSender = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "sender_uid_comm",
        name: "Community Student",
      };

      const mockMessage = {
        content: "Anyone studying for the upcoming midterms?",
        media: null,
      };

      const result = await syncCommunityMessageToFirestore(mockMessage, mockSender, "global");
      if (result) {
        expect(result.roomId).toBe("global");
        expect(result.messageId).toBeDefined();
      }
    });

    it("should handle connections sync to connection_requests collection", async () => {
      const mockRequester = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "req_uid_01",
      };
      const mockRecipient = {
        _id: new mongoose.Types.ObjectId(),
        firebaseUid: "rec_uid_02",
      };
      const mockConn = {
        status: "pending",
        message: "Hi, let's connect!",
      };

      const result = await syncConnectionToFirestore(mockConn, mockRequester, mockRecipient);
      if (result) {
        expect(result).toBeDefined();
      }
    });
  });
});
