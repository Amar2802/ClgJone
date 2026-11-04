import { jest } from "@jest/globals";
import { protect } from "../middleware/auth.js";
import { errorHandler, notFound } from "../middleware/errorHandler.js";
import userRepository from "../repositories/userRepository.js";
import { firebaseAuth } from "../config/firebaseAdmin.js";
import { getPlatformStats } from "../controllers/stats.js";

describe("Cloud Firestore Middleware & Controllers Suite", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("Authentication Middleware (Firebase ID Token)", () => {
    it("should return 401 when no Authorization header is provided", async () => {
      const req = { headers: {} };
      const res = {
        statusCode: 200,
        status: jest.fn(function (code) {
          this.statusCode = code;
          return this;
        }),
      };
      const next = jest.fn();

      await protect(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).toHaveBeenCalledWith(expect.any(Error));
      expect(next.mock.calls[0][0].message).toMatch(/not authorized|no token provided/i);
    });

    it("should authenticate with a valid Firebase ID token and attach canonical Firestore user to req", async () => {
      const mockUid = "firebase_canonical_uid_456";
      const mockEmail = "student@campus.edu";
      const token = "valid-firebase-id-token";

      const req = {
        headers: {
          authorization: `Bearer ${token}`,
        },
      };
      const res = {
        status: jest.fn().mockReturnThis(),
      };
      const next = jest.fn();

      jest.spyOn(firebaseAuth, "verifyIdToken").mockResolvedValue({
        uid: mockUid,
        email: mockEmail,
        name: "Campus Student",
      });

      jest.spyOn(userRepository, "findById").mockResolvedValue({
        _id: mockUid,
        uid: mockUid,
        email: mockEmail,
        name: "Campus Student",
        profile: { college: "Tech University" },
      });

      await protect(req, res, next);

      expect(req.user).toBeDefined();
      expect(req.user.uid).toBe(mockUid);
      expect(req.firebaseUser.uid).toBe(mockUid);
      expect(next).toHaveBeenCalledTimes(1);
    });

    it("should auto-provision a Firestore user document when a mobile user logs in for the first time", async () => {
      const mockUid = "mobile_new_uid_789";
      const mockEmail = "firsttime@mobile.clgjone.app";
      const token = "mobile-first-time-token";

      const req = {
        headers: {
          authorization: `Bearer ${token}`,
        },
      };
      const res = {
        status: jest.fn().mockReturnThis(),
      };
      const next = jest.fn();

      jest.spyOn(firebaseAuth, "verifyIdToken").mockResolvedValue({
        uid: mockUid,
        email: mockEmail,
        name: "Mobile First User",
      });

      // User does not exist initially in Firestore
      jest.spyOn(userRepository, "findById").mockResolvedValueOnce(null);
      jest.spyOn(userRepository, "findByEmail").mockResolvedValueOnce(null);

      // Auto-provision user
      const createdUser = {
        _id: mockUid,
        uid: mockUid,
        email: mockEmail,
        name: "Mobile First User",
        profileCompleted: false,
      };
      jest.spyOn(userRepository, "create").mockResolvedValue(createdUser);

      await protect(req, res, next);

      expect(userRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          uid: mockUid,
          email: mockEmail,
          name: "Mobile First User",
        })
      );
      expect(req.user).toEqual(createdUser);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe("Error Handler Middleware", () => {
    it("notFound handler should produce 404 error", () => {
      const req = { originalUrl: "/api/unknown-endpoint" };
      const res = {
        status: jest.fn().mockReturnThis(),
      };
      const next = jest.fn();

      notFound(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });

    it("errorHandler should format error responses gracefully", () => {
      const err = new Error("Firestore access error");
      const req = {};
      const res = {
        statusCode: 500,
        status: jest.fn(function (code) {
          this.statusCode = code;
          return this;
        }),
        json: jest.fn(),
      };
      const next = jest.fn();

      errorHandler(err, req, res, next);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Firestore access error",
        })
      );
    });
  });

  describe("Stats Controller (Unified Firestore Aggregation)", () => {
    it("should return aggregated counts from Firestore collections", async () => {
      const req = {};
      const res = {
        json: jest.fn(),
      };
      const next = jest.fn();

      await getPlatformStats(req, res, next);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          verifiedStudents: expect.any(Number),
          roommateMatches: expect.any(Number),
          campusClubs: expect.any(Number),
        })
      );
    });
  });
});
