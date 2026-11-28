import {
  mapFirestoreUserToAppUser,
  mapAppUserToFirestore,
} from "@/services/firestore/users";
import { mapRoommateProfileToApp } from "@/services/firestore/roommates";
import { mapFirestoreMessageToApp } from "@/services/firestore/chats";

describe("Cross-Platform Firestore Schema Compatibility", () => {
  describe("User Document Mapping", () => {
    it("should transform mobile Firestore user schema into full React user model", () => {
      const mobileDoc = {
        uid: "user_test_mobile_123",
        email: "student@university.edu",
        name: "Test Student",
        avatarUrl: "https://example.com/photo.jpg",
        bannerUrl: "https://example.com/banner.jpg",
        bio: "CS sophomore looking for flatmate",
        college: "Tech University",
        branch: "Computer Science",
        year: "2nd Year",
        gender: "male",
        verificationStatus: "verified",
        isLookingForRoommate: true,
        city: "Bengaluru",
        area: "Indiranagar",
        budgetMin: 8000,
        budgetMax: 15000,
        interestTags: ["coding", "gym", "music"],
        sleepSchedule: "early",
        cleanlinessLevel: 4,
        smoking: "no",
        drinking: "occasionally",
        livesAlone: false,
        preferredGender: "male",
        profileCompleted: true,
        isActive: true,
      };

      const mapped = mapFirestoreUserToAppUser(mobileDoc, mobileDoc.uid);

      expect(mapped.uid).toBe("user_test_mobile_123");
      expect(mapped._id).toBe("user_test_mobile_123");
      expect(mapped.profileImage).toBe("https://example.com/photo.jpg");
      expect(mapped.coverImage).toBe("https://example.com/banner.jpg");
      expect(mapped.college).toBe("Tech University");
      expect(mapped.accommodationIntent).toContain("roommate");
      expect(mapped.profile.college).toBe("Tech University");
      expect(mapped.preferences.cleanlinessLevel).toBe("4");
      expect(mapped.preferences.sleepSchedule).toBe("early");
    });

    it("should transform web update payload into canonical Firestore schema", () => {
      const webUpdate = {
        name: "Updated Name",
        accommodationIntent: ["roommate", "room"],
        preferences: {
          cleanlinessLevel: "5",
          sleepSchedule: "flexible",
          smokingPreference: "no",
          drinkingPreference: "no",
          preferredRoommateGender: "any",
        },
        profile: {
          college: "MIT",
          branch: "AI & ML",
          year: "3rd Year",
        },
      };

      const firestorePayload = mapAppUserToFirestore(webUpdate);

      expect(firestorePayload.name).toBe("Updated Name");
      expect(firestorePayload.isLookingForRoommate).toBe(true);
      expect(firestorePayload.cleanlinessLevel).toBe(5);
      expect(firestorePayload.sleepSchedule).toBe("flexible");
      expect(firestorePayload.smoking).toBe("no");
      expect(firestorePayload.college).toBe("MIT");
      expect(firestorePayload.branch).toBe("AI & ML");
      expect(firestorePayload.year).toBe("3rd Year");
      expect(firestorePayload.updatedAt).toBeDefined();
    });
  });

  describe("Roommate Profile Mapping", () => {
    it("should accurately map roommate_profiles document with denormalized fields", () => {
      const docData = {
        userId: "uid_456",
        bio: "Looking for 2BHK roommate",
        city: "Mumbai",
        area: "Powai",
        budgetMin: 12000,
        budgetMax: 20000,
        interestTags: ["reading", "badminton"],
        sleepSchedule: "late",
        cleanlinessLevel: 3,
        smoking: "no",
        drinking: "no",
        livesAlone: true,
        lookingForRoommate: true,
        preferredGender: "any",
        userName: "Aarav Sharma",
        userCollege: "IIT Bombay",
        userAvatarUrl: "https://example.com/aarav.jpg",
        userVerificationStatus: "verified",
        userGender: "male",
      };

      const mapped = mapRoommateProfileToApp(docData, "uid_456");

      expect(mapped.userId).toBe("uid_456");
      expect(mapped.name).toBe("Aarav Sharma");
      expect(mapped.college).toBe("IIT Bombay");
      expect(mapped.profileImage).toBe("https://example.com/aarav.jpg");
      expect(mapped.budgetMin).toBe(12000);
      expect(mapped.budgetMax).toBe(20000);
      expect(mapped.sleepSchedule).toBe("late");
      expect(mapped.cleanlinessLevel).toBe(3);
    });
  });

  describe("Chat Message Mapping", () => {
    it("should format Firestore 1:1 message into UI message bubble structure", () => {
      const msgDoc = {
        chatId: "chat_123",
        senderId: "uid_sender_99",
        senderName: "Ajitesh",
        senderAvatarUrl: "https://example.com/ajitesh.png",
        receiverId: "uid_receiver_88",
        content: "Hey, are you free for a flat visit tomorrow?",
        isRead: false,
        type: "text",
        timestamp: new Date("2026-10-27T10:00:00Z"),
      };

      const mapped = mapFirestoreMessageToApp(msgDoc, "msg_id_001");

      expect(mapped._id).toBe("msg_id_001");
      expect(mapped.content).toBe("Hey, are you free for a flat visit tomorrow?");
      expect(mapped.sender.id).toBe("uid_sender_99");
      expect(mapped.sender.name).toBe("Ajitesh");
      expect(mapped.sender.profileImage).toBe("https://example.com/ajitesh.png");
      expect(mapped.isRead).toBe(false);
      expect(mapped.type).toBe("text");
    });

    it("should handle image and PDF media messages with download link attributes", () => {
      const mediaDoc = {
        chatId: "chat_456",
        senderId: "uid_sender_99",
        senderName: "Ajitesh",
        content: "Attached is the flat layout PDF",
        fileUrl: "https://res.cloudinary.com/demo/flat-layout.pdf",
        fileName: "flat-layout.pdf",
        type: "pdf",
        timestamp: new Date(),
      };

      const mapped = mapFirestoreMessageToApp(mediaDoc, "msg_media_002");

      expect(mapped.type).toBe("pdf");
      expect(mapped.media).toBeDefined();
      expect(mapped.media.url).toBe("https://res.cloudinary.com/demo/flat-layout.pdf");
      expect(mapped.media.name).toBe("flat-layout.pdf");
      expect(mapped.media.mimeType).toBe("application/pdf");
    });
  });
});
