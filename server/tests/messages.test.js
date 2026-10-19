import { jest } from "@jest/globals";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { app, server } from "../server.js";
import User from "../models/User.js";
import Message from "../models/Message.js";
import Community from "../models/Community.js";

const senderId = new mongoose.Types.ObjectId().toString();
const receiverId = new mongoose.Types.ObjectId().toString();
const token = jwt.sign({ id: senderId }, process.env.JWT_SECRET || "default_jwt_secret_for_test");

describe("Messages Controller & Routes", () => {
  let userFindByIdSpy;
  let messageCreateSpy;
  let messageFindSpy;
  let messageFindByIdSpy;
  let communityFindByIdSpy;

  beforeAll(() => {
    userFindByIdSpy = jest.spyOn(User, "findById");
    messageCreateSpy = jest.spyOn(Message, "create");
    messageFindSpy = jest.spyOn(Message, "find");
    messageFindByIdSpy = jest.spyOn(Message, "findById");
    communityFindByIdSpy = jest.spyOn(Community, "findById");
  });

  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    userFindByIdSpy.mockReset();
    messageCreateSpy.mockReset();
    messageFindSpy.mockReset();
    messageFindByIdSpy.mockReset();
    communityFindByIdSpy.mockReset();

    // Default authenticated sender user mock
    userFindByIdSpy.mockImplementation((id) => {
      const idStr = id?.toString();
      if (idStr === senderId) {
        return {
          select: jest.fn().mockResolvedValue({
            _id: new mongoose.Types.ObjectId(senderId),
            name: "Sender User",
            email: "sender@college.edu",
            profile: { college: "Engineering College" },
          }),
        };
      }
      if (idStr === receiverId) {
        return Promise.resolve({
          _id: new mongoose.Types.ObjectId(receiverId),
          name: "Receiver User",
          email: "receiver@college.edu",
        });
      }
      return Promise.resolve(null);
    });
  });

  describe("POST /api/messages", () => {
    it("should return 401 if no authorization token is provided", async () => {
      const res = await request(app)
        .post("/api/messages")
        .send({ receiverId, content: "Hello" })
        .expect(401);

      expect(res.body.message).toContain("Not authorized");
    });

    it("should return 400 if receiverId/recipient is missing", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Hello world" })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
    });

    it("should reject an explicit null media value instead of silently accepting an invalid payload", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId, content: "Hello", media: null })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "media" }),
        ])
      );
    });

    it("should return 400 if receiver ID format is invalid", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId: "invalid-mongo-id", content: "Hello" })
        .expect(400);

      expect(res.body.message).toContain("Invalid receiver ID format");
    });

    it("should return 400 if sender tries to send a message to themselves", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId: senderId, content: "Talking to myself" })
        .expect(400);

      expect(res.body.message).toContain("cannot send a message to yourself");
    });

    it("should return 400 if both content and media are empty", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId, content: "   " })
        .expect(400);

      expect(res.body.message).toContain("content or media is required");
    });

    it("should succeed and create personal message when receiverId is supplied", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        sender: senderId,
        receiver: receiverId,
        content: "Hey there!",
        createdAt: new Date(),
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(mockMsg),
        }),
      });

      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId, content: "Hey there!" })
        .expect(201);

      expect(messageCreateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          chatType: "personal",
          content: "Hey there!",
        })
      );
      expect(res.body).toHaveProperty("content", "Hey there!");
    });

    it("should succeed and create personal message when recipient is supplied (frontend compatibility)", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        sender: senderId,
        receiver: receiverId,
        content: "Compatibility test",
        createdAt: new Date(),
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(mockMsg),
        }),
      });

      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ recipient: receiverId, content: "Compatibility test" })
        .expect(201);

      expect(res.body).toHaveProperty("content", "Compatibility test");
    });

    it("should succeed when sending base64 media attachment", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        sender: senderId,
        receiver: receiverId,
        content: "",
        media: { url: "data:image/png;base64,iVBORw0KGgo...", kind: "image" },
        createdAt: new Date(),
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(mockMsg),
        }),
      });

      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({
          receiverId,
          content: "",
          media: {
            name: "test.png",
            data: "data:image/png;base64,iVBORw0KGgo...",
            type: "image/png",
          },
        })
        .expect(201);

      expect(res.body).toHaveProperty("media");
    });
  });

  describe("GET /api/messages/:otherUserId", () => {
    it("should return personal chat history between two users", async () => {
      messageFindSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({
            sort: jest.fn().mockResolvedValue([
              { _id: "msg1", content: "Hello", sender: senderId, receiver: receiverId },
              { _id: "msg2", content: "Hi there!", sender: receiverId, receiver: senderId },
            ]),
          }),
        }),
      });

      const res = await request(app)
        .get(`/api/messages/${receiverId}`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
    });
  });

  describe("GET and POST /api/communities/:id/messages", () => {
    const communityId = new mongoose.Types.ObjectId().toString();

    it("should return messages for a community", async () => {
      communityFindByIdSpy.mockResolvedValue({
        _id: communityId,
        name: "Campus Tech Club",
      });

      messageFindSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          sort: jest.fn().mockResolvedValue([
            { _id: "cmsg1", content: "Welcome to Tech Club", roomId: communityId },
          ]),
        }),
      });

      const res = await request(app)
        .get(`/api/communities/${communityId}/messages`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body[0].content).toBe("Welcome to Tech Club");
    });

    it("should allow a community member to send a community message", async () => {
      communityFindByIdSpy.mockResolvedValue({
        _id: communityId,
        name: "Campus Tech Club",
        members: [new mongoose.Types.ObjectId(senderId)],
      });

      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        chatType: "community",
        roomId: communityId,
        sender: senderId,
        content: "Hello Tech Club members!",
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockMsg),
      });

      const res = await request(app)
        .post(`/api/communities/${communityId}/messages`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Hello Tech Club members!" })
        .expect(201);

      expect(res.body.content).toBe("Hello Tech Club members!");
    });
  });
});
