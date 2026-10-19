import { jest } from "@jest/globals";
import request from "supertest";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import User from "../models/User.js";

describe("Auth Controller & Routes", () => {
  let findOneSpy;
  let createSpy;

  beforeAll(() => {
    // Spy on User model static methods
    findOneSpy = jest.spyOn(User, "findOne");
    createSpy = jest.spyOn(User, "create");
  });

  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    findOneSpy.mockReset();
    createSpy.mockReset();
  });

  describe("POST /api/auth/signup", () => {
    it("should fail validation if email is missing", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({
          name: "Test User",
          password: "password123",
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors.some(e => e.field === "email")).toBe(true);
    });

    it("should fail validation if password is too short", async () => {
      const res = await request(app)
        .post("/api/auth/signup")
        .send({
          name: "Test User",
          email: "test@student.edu",
          password: "123",
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors.some(e => e.field === "password")).toBe(true);
    });

    it("should succeed when valid data is sent", async () => {
      // Mock User.findOne to return null (user doesn't exist)
      findOneSpy.mockResolvedValue(null);
      // Mock User.create to return a mock user object
      createSpy.mockResolvedValue({
        _id: "mockuserid123",
        name: "Test User",
        email: "test@student.edu",
        phone: "1234567890",
      });

      const res = await request(app)
        .post("/api/auth/signup")
        .send({
          name: "Test User",
          email: "test@student.edu",
          password: "password123",
          phone: "1234567890",
        })
        .expect(201);

      expect(res.body).toHaveProperty("token");
      expect(res.body.email).toBe("test@student.edu");
    });

    it("should return 400 if user with email already exists", async () => {
      findOneSpy.mockResolvedValue({
        _id: "existing123",
        email: "test@student.edu",
      });

      const res = await request(app)
        .post("/api/auth/signup")
        .send({
          name: "Test User",
          email: "test@student.edu",
          password: "password123",
        })
        .expect(400);

      expect(res.body.message).toContain("already exists");
    });
  });

  describe("POST /api/auth/login", () => {
    it("should fail validation if email is missing", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ password: "password123" })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
    });

    it("should fail with 401 if user not found", async () => {
      findOneSpy.mockResolvedValue(null);

      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "unknown@student.edu", password: "password123" })
        .expect(401);

      expect(res.body.message).toContain("Invalid email or password");
    });

    it("should return 401 with Google notice if user has no password and has googleId", async () => {
      findOneSpy.mockResolvedValue({
        _id: "googleuser123",
        email: "google@student.edu",
        googleId: "gid123456",
        password: "",
      });

      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "google@student.edu", password: "password123" })
        .expect(401);

      expect(res.body.message).toContain("Google");
    });

    it("should succeed with valid email and password", async () => {
      const mockMatch = jest.fn().mockResolvedValue(true);
      findOneSpy.mockResolvedValue({
        _id: "validuser123",
        name: "Valid User",
        email: "valid@student.edu",
        password: "hashedpassword",
        matchPassword: mockMatch,
      });

      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "valid@student.edu", password: "correctpassword" })
        .expect(200);

      expect(res.body).toHaveProperty("token");
      expect(res.body.email).toBe("valid@student.edu");
    });
  });

  describe("POST /api/auth/forgot-password", () => {
    it("should fail validation if email is missing", async () => {
      const res = await request(app)
        .post("/api/auth/forgot-password")
        .send({})
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
    });

    it("should generate code and return success message", async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      findOneSpy.mockResolvedValue({
        email: "test@student.edu",
        save: mockSave,
      });

      const res = await request(app)
        .post("/api/auth/forgot-password")
        .send({ email: "test@student.edu" })
        .expect(200);

      expect(res.body.message).toBe("Verification code sent to email");
      expect(mockSave).toHaveBeenCalled();
    });
  });

  describe("POST /api/auth/reset-password", () => {
    it("should reset password when correct code is submitted", async () => {
      const mockSave = jest.fn().mockResolvedValue(true);
      findOneSpy.mockResolvedValue({
        email: "test@student.edu",
        resetPasswordCode: "123456",
        resetPasswordExpires: new Date(Date.now() + 50000),
        save: mockSave,
      });

      const res = await request(app)
        .post("/api/auth/reset-password")
        .send({
          email: "test@student.edu",
          code: "123456",
          newPassword: "newpassword123",
        })
        .expect(200);

      expect(res.body.message).toContain("Password reset successfully");
      expect(mockSave).toHaveBeenCalled();
    });

    it("should fail if code is invalid", async () => {
      findOneSpy.mockResolvedValue({
        email: "test@student.edu",
        resetPasswordCode: "123456",
        resetPasswordExpires: new Date(Date.now() + 50000),
      });

      const res = await request(app)
        .post("/api/auth/reset-password")
        .send({
          email: "test@student.edu",
          code: "999999",
          newPassword: "newpassword123",
        })
        .expect(400);

      expect(res.body.message).toContain("Invalid verification code");
    });
  });
});
