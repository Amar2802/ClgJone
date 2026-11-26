import Joi from "joi";

export const updateProfileSchema = Joi.object({
  body: Joi.object({
    name: Joi.string().min(2).max(50).optional(),
    phone: Joi.string().allow("").optional(),
    collegeEmail: Joi.string().email().allow("").optional(),
    collegeIdNumber: Joi.string().allow("").optional(),
    age: Joi.number().min(16).max(100).allow(null).optional(),
    gender: Joi.string().allow("").optional(),
    city: Joi.string().allow("").optional(),
    state: Joi.string().allow("").optional(),
    college: Joi.string().allow("").optional(),
    course: Joi.string().allow("").optional(),
    year: Joi.string().allow("").optional(),
    branch: Joi.string().allow("").optional(),
    userType: Joi.string().allow("").optional(),
    targetCity: Joi.string().allow("").optional(),
    flatType: Joi.string().allow("").optional(),
    coachingOrCompany: Joi.string().allow("").optional(),
    bio: Joi.string().allow("").max(500).optional(),
    profileImage: Joi.string().allow("").optional(),
    coverImage: Joi.string().allow("").optional(),
    interests: Joi.array().items(Joi.string()).optional(),
    hobbies: Joi.array().items(Joi.string()).optional(),
    languages: Joi.array().items(Joi.string()).optional(),
    accommodationIntent: Joi.array().items(Joi.string().valid("roommate", "room")).optional(),
    profileCompleted: Joi.boolean().optional(),
    profile: Joi.object({
      college: Joi.string().allow("").optional(),
      course: Joi.string().allow("").optional(),
      year: Joi.string().allow("").optional(),
      branch: Joi.string().allow("").optional(),
      gender: Joi.string().allow("").optional(),
      bio: Joi.string().allow("").optional(),
      profileImage: Joi.string().allow("").optional(),
      targetCity: Joi.string().allow("").optional(),
      flatType: Joi.string().allow("").optional(),
      coachingOrCompany: Joi.string().allow("").optional(),
      sleep_schedule: Joi.string().allow("").optional(),
      cleanliness: Joi.string().allow("").optional(),
      study_habits: Joi.string().allow("").optional(),
      smoking_drinking: Joi.string().allow("").optional(),
    }).optional(),
    preferences: Joi.object({
      accommodationIntent: Joi.array().items(Joi.string().valid("roommate", "room")).optional(),
      budgetRange: Joi.string().allow("").optional(),
      preferredLocation: Joi.string().allow("").optional(),
      preferredRoomType: Joi.string().allow("").optional(),
      preferredRoommateGender: Joi.string().allow("").optional(),
      foodPreference: Joi.string().allow("").optional(),
      moveInDate: Joi.string().allow("").optional(),
      smokingPreference: Joi.string().allow("").optional(),
      drinkingPreference: Joi.string().allow("").optional(),
      cleanlinessLevel: Joi.string().allow("").optional(),
      sleepSchedule: Joi.string().allow("").optional(),
      studyHabits: Joi.string().allow("").optional(),
      studyPreference: Joi.string().allow("").optional(),
      guestPolicy: Joi.string().allow("").optional(),
      petsPreference: Joi.string().allow("").optional(),
      interests: Joi.array().items(Joi.string()).optional(),
    }).optional(),
    socialLinks: Joi.object({
      linkedin: Joi.string().allow("").uri().optional(),
      instagram: Joi.string().allow("").optional(),
      portfolio: Joi.string().allow("").uri().optional(),
    }).optional(),
  }),
});

export const updatePreferencesSchema = Joi.object({
  body: Joi.object({
    accommodationIntent: Joi.array().items(Joi.string().valid("roommate", "room")).optional(),
    budgetRange: Joi.string().allow("").optional(),
    preferredLocation: Joi.string().allow("").optional(),
    preferredRoomType: Joi.string().allow("").optional(),
    preferredRoommateGender: Joi.string().allow("").optional(),
    foodPreference: Joi.string().allow("").optional(),
    moveInDate: Joi.string().allow("").optional(),
    smokingPreference: Joi.string().allow("").optional(),
    drinkingPreference: Joi.string().allow("").optional(),
    cleanlinessLevel: Joi.string().allow("").optional(),
    sleepSchedule: Joi.string().allow("").optional(),
    studyHabits: Joi.string().allow("").optional(),
    studyPreference: Joi.string().allow("").optional(),
    guestPolicy: Joi.string().allow("").optional(),
    petsPreference: Joi.string().allow("").optional(),
    interests: Joi.array().items(Joi.string()).optional(),
  }),
});

export const updatePrivacySchema = Joi.object({
  body: Joi.object({
    showPhone: Joi.boolean().optional(),
    showEmail: Joi.boolean().optional(),
    showSocials: Joi.boolean().optional(),
    publicProfileVisibility: Joi.boolean().optional(),
  }),
});

export const verifyProfileSchema = Joi.object({
  body: Joi.object({
    verificationMethod: Joi.string()
      .valid("college-email", "college-id", "document")
      .optional()
      .default("college-email"),
    collegeEmail: Joi.string().email().allow("").optional(),
    collegeIdNumber: Joi.string().allow("").optional(),
    documentUrl: Joi.string().uri().allow("").optional(),
    documentName: Joi.string().allow("").optional(),
    notes: Joi.string().allow("").optional(),
  }),
});

export const changePasswordSchema = Joi.object({
  body: Joi.object({
    currentPassword: Joi.string().allow("").optional(),
    newPassword: Joi.string().min(6).required().messages({
      "string.min": "New password must be at least 6 characters long",
      "any.required": "New password is required",
    }),
  }),
});
