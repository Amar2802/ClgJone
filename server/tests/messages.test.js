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
  let messageFindOneSpy;
  let communityFindByIdSpy;

  beforeAll(() => {
    userFindByIdSpy = jest.spyOn(User, "findById");
    messageCreateSpy = jest.spyOn(Message, "create");
    messageFindSpy = jest.spyOn(Message, "find");
    messageFindByIdSpy = jest.spyOn(Message, "findById");
    messageFindOneSpy = jest.spyOn(Message, "findOne");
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
    messageFindOneSpy.mockReset();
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

    it("should succeed and return existing message when clientTempId matches (idempotency)", async () => {
      const tempId = "tmp_client_unique_123";
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        sender: senderId,
        receiver: receiverId,
        content: "Already persisted message",
        clientTempId: tempId,
        createdAt: new Date(),
        toJSON: function () {
          return this;
        },
      };

      messageFindOneSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(mockMsg),
        }),
      });

      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({ receiverId, content: "Already persisted message", clientTempId: tempId })
        .expect(200);

      expect(res.body).toHaveProperty("content", "Already persisted message");
      expect(messageCreateSpy).not.toHaveBeenCalled();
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

    it("should succeed when sending a string media value", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        sender: senderId,
        receiver: receiverId,
        content: "Check this link",
        media: { url: "https://example.com/image.png", name: "shared-file", mimeType: "", size: null, kind: "file" },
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
          content: "Check this link",
          media: "https://example.com/image.png",
        })
        .expect(201);

      expect(res.body).toHaveProperty("media");
    });

    it("should return 400 validation error when media is explicitly null", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({
          receiverId,
          content: "Hello",
          media: null,
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: "media",
            message: expect.stringContaining("must be one of [object, string]"),
          }),
        ])
      );
    });

    it("should return 400 validation error when media is a number", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({
          receiverId,
          content: "Hello",
          media: 12345,
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: "media",
            message: expect.stringContaining("must be one of [object, string]"),
          }),
        ])
      );
    });

    it("should return 400 validation error when media is an array", async () => {
      const res = await request(app)
        .post("/api/messages")
        .set("Authorization", `Bearer ${token}`)
        .send({
          receiverId,
          content: "Hello",
          media: ["attachment1.png"],
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: "media",
            message: expect.stringContaining("must be one of [object, string]"),
          }),
        ])
      );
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

    it("should support limit pagination for faster conversation loading", async () => {
      const mockQuery = {
        populate: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: "msg2", content: "Latest message", sender: receiverId, receiver: senderId },
          { _id: "msg1", content: "Hello", sender: senderId, receiver: receiverId },
        ]),
      };

      messageFindSpy.mockReturnValue(mockQuery);

      const res = await request(app)
        .get(`/api/messages/${receiverId}?limit=10`)
        .set("Authorization", `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(2);
      expect(mockQuery.limit).toHaveBeenCalledWith(10);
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

    it("should allow a community member to send a community message with an attachment", async () => {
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
        content: "Attached document",
        media: { url: "data:application/pdf;base64,JVBERi...", kind: "file", name: "doc.pdf" },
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
        .send({
          content: "Attached document",
          media: {
            name: "doc.pdf",
            data: "data:application/pdf;base64,JVBERi...",
            type: "application/pdf",
          },
        })
        .expect(201);

      expect(res.body.content).toBe("Attached document");
      expect(res.body).toHaveProperty("media");
    });
  });

  describe("POST /api/messages/community", () => {
    it("should send a community message without media", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        chatType: "community",
        roomId: "engineering-college",
        sender: senderId,
        content: "Campus wide announcement",
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockMsg),
      });

      const res = await request(app)
        .post("/api/messages/community")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Campus wide announcement" })
        .expect(201);

      expect(res.body.content).toBe("Campus wide announcement");
    });

    it("should send a community message with an attachment", async () => {
      const mockMsg = {
        _id: new mongoose.Types.ObjectId(),
        chatType: "community",
        roomId: "engineering-college",
        sender: senderId,
        content: "Event poster",
        media: { url: "https://example.com/poster.jpg", kind: "image" },
        toJSON: function () {
          return this;
        },
      };

      messageCreateSpy.mockResolvedValue(mockMsg);
      messageFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockResolvedValue(mockMsg),
      });

      const res = await request(app)
        .post("/api/messages/community")
        .set("Authorization", `Bearer ${token}`)
        .send({
          content: "Event poster",
          media: {
            url: "https://example.com/poster.jpg",
            name: "poster.jpg",
            kind: "image",
          },
        })
        .expect(201);

      expect(res.body.content).toBe("Event poster");
      expect(res.body).toHaveProperty("media");
    });

    it("should reject community message when media is null", async () => {
      const res = await request(app)
        .post("/api/messages/community")
        .set("Authorization", `Bearer ${token}`)
        .send({
          content: "Event poster",
          media: null,
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
      expect(res.body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            field: "media",
            message: expect.stringContaining("must be one of [object, string]"),
          }),
        ])
      );
    });
  });
});
