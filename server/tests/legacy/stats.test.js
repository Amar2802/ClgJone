import request from "supertest";
import { jest } from "@jest/globals";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import Connection from "../models/Connection.js";
import Community from "../models/Community.js";
import { _clearStatsCache } from "../controllers/statsController.js";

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
    _clearStatsCache();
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

    expect(res.body).toHaveProperty("verifiedStudents", 0);
    expect(res.body).toHaveProperty("activeCampuses", 0);
    expect(res.body).toHaveProperty("roommateMatches", 0);
    expect(res.body).toHaveProperty("campusClubs", 0);
    expect(res.body.partnerCampuses).toBe("Coming soon");
  });

  it("should serve from memory cache on consecutive calls within TTL", async () => {
    userCountSpy.mockResolvedValueOnce(10);
    userDistinctSpy.mockResolvedValueOnce(["Stanford"]);
    connCountSpy.mockResolvedValueOnce(5);
    commCountSpy.mockResolvedValueOnce(2);

    // First call populates cache
    const firstRes = await request(app).get("/api/stats").expect(200);
    expect(firstRes.body.verifiedStudents).toBe(10);
    expect(userCountSpy).toHaveBeenCalledTimes(1);

    // Second call should hit the cache without calling countDocuments again
    const cachedRes = await request(app).get("/api/stats").expect(200);
    expect(cachedRes.body.verifiedStudents).toBe(10);
    expect(userCountSpy).toHaveBeenCalledTimes(1);

    // Explicit bypass with ?fresh=true forces a refresh
    userCountSpy.mockResolvedValueOnce(11);
    userDistinctSpy.mockResolvedValueOnce(["Stanford"]);
    connCountSpy.mockResolvedValueOnce(5);
    commCountSpy.mockResolvedValueOnce(2);

    const freshRes = await request(app).get("/api/stats?fresh=true").expect(200);
    expect(freshRes.body.verifiedStudents).toBe(11);
    expect(userCountSpy).toHaveBeenCalledTimes(2);
  });
});
