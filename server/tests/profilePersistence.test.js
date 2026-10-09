import { jest } from "@jest/globals";
import request from "supertest";
import { app, server } from "../server.js";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

describe("Persistent User Profile & Preferences Lifecycle", () => {
  let findByIdSpy;
  let jwtVerifySpy;

  const createMockUser = () => ({
    _id: "user1234567890",
    name: "Alex Johnson",
    email: "alex@college.edu",
    phone: "9876543210",
    gender: "Non-binary",
    bio: "CS sophomore interested in AI & web dev.",
    userType: "Student",
    accommodationIntent: [],
    profileCompleted: false,
    profile: {
      college: "Stanford University",
      course: "Computer Science",
      year: "2nd Year",
      branch: "Software Systems",
      gender: "Non-binary",
      bio: "CS sophomore interested in AI & web dev.",
      profileImage: "",
      targetCity: "",
      flatType: "",
      coachingOrCompany: "",
      sleep_schedule: "",
      cleanliness: "",
      study_habits: "",
      smoking_drinking: "",
    },
    preferences: {
      preferredRoomType: "Single Private Room",
      preferredRoommateGender: "No Preference / Any",
      preferredLocation: "Palo Alto Campus",
      budgetRange: "$1000 - $1400",
      foodPreference: "Vegetarian Only",
      smokingPreference: "Non-smoker",
      drinkingPreference: "Non-drinker",
      cleanlinessLevel: "Very Clean",
      sleepSchedule: "Night Owl",
      studyHabits: "Quiet",
      studyPreference: "Quiet",
      guestPolicy: "Weekends only",
      petsPreference: "No pets",
      interests: ["Coding", "Hiking", "Music"],
    },
    socialLinks: {
      linkedin: "https://linkedin.com/in/alex",
      instagram: "@alex_j",
      portfolio: "https://alex.dev",
    },
    privacySettings: {
      showPhone: false,
      showEmail: true,
      showSocials: true,
      publicProfileVisibility: true,
    },
    save: jest.fn().mockImplementation(function () {
      return Promise.resolve(this);
    }),
    toObject: function () {
      return { ...this };
    },
  });

  const createMockQuery = (user) => ({
    select: jest.fn().mockReturnThis(),
    then: (onResolve, onReject) => Promise.resolve(user).then(onResolve, onReject),
    catch: (onReject) => Promise.resolve(user).catch(onReject),
  });

  beforeAll(() => {
    findByIdSpy = jest.spyOn(User, "findById");
    jwtVerifySpy = jest.spyOn(jwt, "verify");
  });

  afterAll(async () => {
    await mongoose.connection.close();
    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    findByIdSpy.mockReset();
    jwtVerifySpy.mockReset();
    jwtVerifySpy.mockReturnValue({ id: "user1234567890" });
    findByIdSpy.mockReturnValue(createMockQuery(createMockUser()));
  });

  describe("GET /api/users/profile", () => {
    it("should retrieve persistent user profile and preferences from database", async () => {
      const mockUser = createMockUser();
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const res = await request(app)
        .get("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.name).toBe("Alex Johnson");
      expect(res.body.user.profile.college).toBe("Stanford University");
      expect(res.body.user.profile.branch).toBe("Software Systems");
      expect(res.body.user.preferences.preferredRoomType).toBe("Single Private Room");
      expect(res.body.user.preferences.foodPreference).toBe("Vegetarian Only");
      expect(res.body.user.preferences.sleepSchedule).toBe("Night Owl");
      expect(typeof res.body.completionPercentage).toBe("number");
    });

    it("should reject unauthenticated request with 401", async () => {
      await request(app)
        .get("/api/users/profile")
        .expect(401);
    });
  });

  describe("PUT /api/users/profile", () => {
    it("should update basic profile, branch, and preferences atomically", async () => {
      const mockUser = createMockUser();
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const updatePayload = {
        name: "Alex M. Johnson",
        college: "MIT",
        course: "EECS",
        year: "3rd Year",
        branch: "Artificial Intelligence",
        preferences: {
          budgetRange: "$1200 - $1600",
          preferredRoomType: "Single Private Room",
          sleepSchedule: "Early Bird",
          cleanlinessLevel: "Very Clean",
          studyHabits: "Quiet",
          smokingPreference: "Non-smoker",
          foodPreference: "Vegan Only",
        },
      };

      const res = await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send(updatePayload)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockUser.name).toBe("Alex M. Johnson");
      expect(mockUser.profile.college).toBe("MIT");
      expect(mockUser.profile.branch).toBe("Artificial Intelligence");
      expect(mockUser.preferences.budgetRange).toBe("$1200 - $1600");
      expect(mockUser.preferences.foodPreference).toBe("Vegan Only");
      expect(mockUser.preferences.sleepSchedule).toBe("Early Bird");
      expect(mockUser.profileCompleted).toBe(true);
      expect(mockUser.save).toHaveBeenCalled();
    });

    it("should reject invalid field types (e.g. invalid age)", async () => {
      const res = await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send({ age: 10 }) // Min age is 16
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
    });

    it("should save accommodationIntent student categories (both roommate and room)", async () => {
      const mockUser = createMockUser();
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const res = await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send({
          accommodationIntent: ["roommate", "room"],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockUser.accommodationIntent).toEqual(["roommate", "room"]);
      expect(mockUser.save).toHaveBeenCalled();
    });

    it("should reject invalid accommodationIntent category values", async () => {
      const res = await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send({
          accommodationIntent: ["not_a_valid_category"],
        })
        .expect(400);

      expect(res.body.message).toBe("Validation failed");
    });

    it("should deduplicate accommodationIntent categories", async () => {
      const mockUser = createMockUser();
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const res = await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send({
          accommodationIntent: ["roommate", "roommate"],
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockUser.accommodationIntent).toEqual(["roommate"]);
    });
  });

  describe("PUT /api/profile/preferences", () => {
    it("should update roommate living habits and preferences securely", async () => {
      const mockUser = createMockUser();
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const prefsPayload = {
        budgetRange: "$900 - $1300",
        preferredLocation: "Near Science Quad",
        preferredRoomType: "Shared Double Room",
        preferredRoommateGender: "Same Gender Only",
        foodPreference: "Vegetarian Only",
        sleepSchedule: "Flexible",
        cleanlinessLevel: "Moderate",
        studyHabits: "Group Study",
        smokingPreference: "Non-smoker",
        drinkingPreference: "Social Drinker",
      };

      const res = await request(app)
        .put("/api/profile/preferences")
        .set("Authorization", "Bearer valid_jwt_token")
        .send(prefsPayload)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(mockUser.preferences.preferredRoomType).toBe("Shared Double Room");
      expect(mockUser.preferences.preferredRoommateGender).toBe("Same Gender Only");
      expect(mockUser.preferences.foodPreference).toBe("Vegetarian Only");
      expect(mockUser.preferences.sleepSchedule).toBe("Flexible");
      expect(mockUser.profileCompleted).toBe(true);
      expect(mockUser.save).toHaveBeenCalled();
    });
  });

  describe("GET /api/users/me (Browser refresh & session restoration)", () => {
    it("should return the latest profile and preferences from database on page refresh", async () => {
      const mockUser = createMockUser();
      mockUser.profileCompleted = true;
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      const res = await request(app)
        .get("/api/users/me")
        .set("Authorization", "Bearer valid_jwt_token")
        .expect(200);

      expect(res.body._id).toBe("user1234567890");
      expect(res.body.name).toBe("Alex Johnson");
      expect(res.body.profileCompleted).toBe(true);
      expect(res.body.profile.college).toBe("Stanford University");
      expect(res.body.preferences.sleepSchedule).toBe("Night Owl");
      expect(res.body.completionPercentage).toBeDefined();
    });
  });

  describe("Profile completion status determination", () => {
    it("should keep profileCompleted false if required basic info or core habits are missing", async () => {
      const mockUser = createMockUser();
      mockUser.name = "Incomplete Student";
      mockUser.profile.college = "";
      mockUser.profileCompleted = false;
      findByIdSpy.mockReturnValue(createMockQuery(mockUser));

      await request(app)
        .put("/api/users/profile")
        .set("Authorization", "Bearer valid_jwt_token")
        .send({
          name: "Incomplete Student",
          college: "",
        })
        .expect(200);

      expect(mockUser.profileCompleted).toBe(false);
    });
  });
});
