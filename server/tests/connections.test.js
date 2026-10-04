import { jest } from "@jest/globals";
import request from "supertest";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import Connection from "../models/Connection.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";

describe("Connections Controller & Routes", () => {
  const mockUserId = new mongoose.Types.ObjectId().toString();
  const mockPeerId = new mongoose.Types.ObjectId().toString();
  const mockToken = jwt.sign({ id: mockUserId }, process.env.JWT_SECRET || "fallback_secret", {
    expiresIn: "1h",
  });

  let userFindByIdSpy;
  let connFindSpy;
  let connFindOneSpy;
  let connCreateSpy;
  let connFindByIdSpy;
  let notifCreateSpy;

  beforeAll(() => {
    userFindByIdSpy = jest.spyOn(User, "findById");
    connFindSpy = jest.spyOn(Connection, "find");
    connFindOneSpy = jest.spyOn(Connection, "findOne");
    connCreateSpy = jest.spyOn(Connection, "create");
    connFindByIdSpy = jest.spyOn(Connection, "findById");
    notifCreateSpy = jest.spyOn(Notification, "create");
  });

  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  const mockUserObj = {
    _id: mockUserId,
    name: "Current User",
    email: "current@college.edu",
  };

  const createMockQuery = (data) => ({
    select: jest.fn().mockResolvedValue(data),
    then: (resolve) => Promise.resolve(data).then(resolve),
    catch: (reject) => Promise.resolve(data).catch(reject),
  });

  beforeEach(() => {
    jest.clearAllMocks();
    userFindByIdSpy.mockImplementation((id) => {
      if (id?.toString() === mockPeerId.toString()) {
        return createMockQuery({
          _id: mockPeerId,
          name: "Peer User",
          email: "peer@college.edu",
        });
      }
      return createMockQuery(mockUserObj);
    });
  });

  describe("GET /api/connections", () => {
    it("should fetch all user connections categorized", async () => {
      const mockConnections = [
        {
          _id: "conn1",
          requester: { _id: mockUserId, name: "Current User" },
          recipient: { _id: mockPeerId, name: "Peer User" },
          status: "accepted",
        },
      ];

      connFindSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({
            sort: jest.fn().mockResolvedValue(mockConnections),
          }),
        }),
      });

      const res = await request(app)
        .get("/api/connections")
        .set("Authorization", `Bearer ${mockToken}`)
        .expect(200);

      expect(res.body).toHaveProperty("accepted");
      expect(res.body.accepted.length).toBe(1);
    });
  });

  describe("POST /api/connections/request", () => {
    it("should reject sending request to self", async () => {
      const res = await request(app)
        .post("/api/connections/request")
        .set("Authorization", `Bearer ${mockToken}`)
        .send({ recipientId: mockUserId })
        .expect(400);

      expect(res.body.message).toContain("cannot send a connection request to yourself");
    });

    it("should successfully create connection request", async () => {
      connFindOneSpy.mockResolvedValueOnce(null);
      connCreateSpy.mockResolvedValueOnce({
        _id: "newconn123",
        requester: mockUserId,
        recipient: mockPeerId,
        status: "pending",
      });
      connFindByIdSpy.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            _id: "newconn123",
            requester: { _id: mockUserId, name: "Current User" },
            recipient: { _id: mockPeerId, name: "Peer" },
            status: "pending",
          }),
        }),
      });
      notifCreateSpy.mockResolvedValueOnce({
        user: mockPeerId,
        type: "connection_request",
        toJSON: () => ({}),
      });

      const res = await request(app)
        .post("/api/connections/request")
        .set("Authorization", `Bearer ${mockToken}`)
        .send({ recipientId: mockPeerId, message: "Let's be roommates!" })
        .expect(201);

      expect(res.body.status).toBe("pending");
    });
  });

  describe("GET /api/connections/status/:targetUserId", () => {
    it("should return connection status with peer", async () => {
      connFindOneSpy.mockResolvedValueOnce({
        _id: "conn123",
        requester: mockUserId,
        recipient: mockPeerId,
        status: "pending",
      });

      const res = await request(app)
        .get(`/api/connections/status/${mockPeerId}`)
        .set("Authorization", `Bearer ${mockToken}`)
        .expect(200);

      expect(res.body.status).toBe("pending_sent");
      expect(res.body.connectionId).toBe("conn123");
    });
  });
});
