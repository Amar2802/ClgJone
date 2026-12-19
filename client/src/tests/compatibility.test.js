import { calculateCompatibility, parseBudgetRange } from "../utils/compatibility";

describe("Centralized Roommate Compatibility", () => {
  it("parses budget ranges from strings and numeric fields", () => {
    expect(parseBudgetRange("₹5,000 - ₹8,000")).toEqual([5000, 8000]);
    expect(parseBudgetRange({ budgetMin: 4000, budgetMax: 6500 })).toEqual([4000, 6500]);
    expect(parseBudgetRange("6k")).toEqual([6000, 6000]);
  });

  it("produces high scores and matching traits for aligned students", () => {
    const alice = {
      profile: { college: "AKTU Lucknow" },
      preferences: {
        sleepSchedule: "Early Bird",
        cleanlinessLevel: "Clean & Tidy",
        budgetRange: "₹5000 - ₹7500",
        smokingPreference: "No",
      },
    };
    const bob = {
      profile: { college: "AKTU Lucknow" },
      preferences: {
        sleepSchedule: "Early Bird",
        cleanlinessLevel: "Clean & Tidy",
        budgetRange: "₹6000 - ₹7000",
        smokingPreference: "No",
      },
    };

    const result = calculateCompatibility(alice, bob);
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.matchingTraits.length).toBeGreaterThan(0);
    expect(result.potentialConflicts).toEqual([]);
  });

  it("identifies potential conflicts when habits differ", () => {
    const alice = {
      preferences: { sleepSchedule: "Early Bird", budgetRange: "₹4000 - ₹5000" },
    };
    const bob = {
      preferences: { sleepSchedule: "Night Owl", budgetRange: "₹12000 - ₹15000" },
    };

    const result = calculateCompatibility(alice, bob);
    expect(result.potentialConflicts.length).toBeGreaterThanOrEqual(2);
  });
});
