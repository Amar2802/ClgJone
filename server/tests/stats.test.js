import request from "supertest";
import { jest } from "@jest/globals";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import Connection from "../models/Connection.js";
import Community from "../models/Community.js";

describe("GET /api/stats", () => {
  let userCountSpy;
  let userDistinctSpy;
  let connCountSpy;
  let commCountSpy;

  beforeAll(() => {
    userCountSpy = jest.spyOn(User, "countDocuments");
    userDistinctSpy = jest.spyOn(User, "distinct");
    connCountSpy = jest.spyOn(Connection, "countDocuments");
    commCountSpy = jest.spyOn(Community, "countDocuments");
  });

  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    userCountSpy.mockReset();
    userDistinctSpy.mockReset();
    connCountSpy.mockReset();
    commCountSpy.mockReset();
  });

  it("should return aggregated platform stats with real counts", async () => {
    userCountSpy.mockResolvedValueOnce(42); // 42 verified students
    userDistinctSpy.mockResolvedValueOnce(["IIT Delhi", "BITS Pilani", "Delhi University"]); // 3 unique campuses
    connCountSpy.mockResolvedValueOnce(18); // 18 accepted matches
    commCountSpy.mockResolvedValueOnce(7); // 7 campus clubs

    const res = await request(app)
      .get("/api/stats")
      .expect(200);

    expect(res.body).toHaveProperty("verifiedStudents", 42);
    expect(res.body).toHaveProperty("activeCampuses", 3);
    expect(res.body).toHaveProperty("roommateMatches", 18);
    expect(res.body).toHaveProperty("campusClubs", 7);
    expect(res.body.partnerCampuses).toBe("3 Active");
  });

  it("should return 0 counts when database has no records without inventing figures", async () => {
    userCountSpy.mockResolvedValueOnce(0);
    userDistinctSpy.mockResolvedValueOnce([]);
    connCountSpy.mockResolvedValueOnce(0);
    commCountSpy.mockResolvedValueOnce(0);

    const res = await request(app)
      .get("/api/stats")
      .expect(200);

    expect(res.body.verifiedStudents).toBe(0);
    expect(res.body.activeCampuses).toBe(0);
    expect(res.body.roommateMatches).toBe(0);
    expect(res.body.campusClubs).toBe(0);
    expect(res.body.partnerCampuses).toBe("Coming soon");
  });
});
