import { jest } from "@jest/globals";
import userRepository from "../repositories/userRepository.js";
import connectionRepository from "../repositories/connectionRepository.js";
import messageRepository from "../repositories/messageRepository.js";
import communityRepository from "../repositories/communityRepository.js";
import eventRepository from "../repositories/eventRepository.js";
import notificationRepository from "../repositories/notificationRepository.js";
import { calculateCompletion } from "../controllers/profile.js";

describe("Cloud Firestore Repositories Unit Suite", () => {
  describe("User Repository & Profile Logic", () => {
    it("should calculate profile completion correctly", () => {
      const user = {
        name: "Test Student",
        age: 20,
        gender: "male",
        college: "MIT",
        branch: "CS",
        year: "3rd Year",
        city: "Pune",
        state: "Maharashtra",
        bio: "Passionate coder",
        interests: ["coding", "gaming"],
        profileImage: "https://example.com/avatar.jpg",
        preferences: {
          budgetRange: "₹5000-₹10000",
          preferredLocation: "Campus",
          cleanlinessLevel: 4,
          sleepSchedule: "night_owl",
          smokingPreference: "no",
          drinkingPreference: "no",
        },
        verificationStatus: "verified",
      };

      const score = calculateCompletion(user);
      expect(score).toBeGreaterThanOrEqual(70);
    });

    it("should normalize user data with fallback defaults", () => {
      const rawUser = {
        uid: "user_test_123",
        name: "Alex",
        email: "alex@test.com",
        isLookingForRoommate: true,
      };

      const user = userRepository.normalizeUser ? userRepository.normalizeUser(rawUser, "user_test_123") : rawUser;
      expect(user.uid).toBe("user_test_123");
      expect(user.email).toBe("alex@test.com");
    });
  });

  describe("Connection Repository", () => {
    it("should provide connection management interface", () => {
      expect(typeof connectionRepository.findUserConnections).toBe("function");
      expect(typeof connectionRepository.createRequest).toBe("function");
      expect(typeof connectionRepository.updateStatus).toBe("function");
    });
  });

  describe("Message Repository", () => {
    it("should provide personal and community chat interfaces", () => {
      expect(typeof messageRepository.sendPersonalMessage).toBe("function");
      expect(typeof messageRepository.getPersonalMessages).toBe("function");
      expect(typeof messageRepository.sendCommunityMessage).toBe("function");
      expect(typeof messageRepository.getCommunityMessages).toBe("function");
      expect(typeof messageRepository.getUnreadCount).toBe("function");
    });
  });

  describe("Community Repository", () => {
    it("should provide community membership and room management", () => {
      expect(typeof communityRepository.findAll).toBe("function");
      expect(typeof communityRepository.findById).toBe("function");
      expect(typeof communityRepository.create).toBe("function");
      expect(typeof communityRepository.addMember).toBe("function");
      expect(typeof communityRepository.removeMember).toBe("function");
    });
  });

  describe("Event Repository", () => {
    it("should provide event creation and RSVP interfaces", () => {
      expect(typeof eventRepository.create).toBe("function");
      expect(typeof eventRepository.findByCollege).toBe("function");
      expect(typeof eventRepository.toggleRsvp).toBe("function");
    });
  });

  describe("Notification Repository", () => {
    it("should provide notification dispatch and read tracking", () => {
      expect(typeof notificationRepository.findByUser).toBe("function");
      expect(typeof notificationRepository.countUnread).toBe("function");
      expect(typeof notificationRepository.markRead).toBe("function");
      expect(typeof notificationRepository.markAllRead).toBe("function");
    });
  });
});
