// Centralized deterministic roommate compatibility scoring (mirrors server/services/compatibilityService.js)

const CRITERIA = [
  { key: "sleepSchedule", altKey: "sleep_schedule", label: "Sleep schedule", weight: 2 },
  { key: "cleanlinessLevel", altKey: "cleanliness", label: "Cleanliness", weight: 2 },
  { key: "studyHabits", altKey: "study_habits", label: "Study habits", weight: 1.5 },
  { key: "smokingPreference", altKey: "smoking", label: "Smoking preference", weight: 2 },
  { key: "drinkingPreference", altKey: "drinking", label: "Drinking preference", weight: 1 },
  { key: "guestPolicy", altKey: "guestPolicy", label: "Guest policy", weight: 1.5 },
  { key: "petsPreference", altKey: "petsPreference", label: "Pets preference", weight: 1 },
  { key: "dietaryPreference", altKey: "dietaryPreference", label: "Dietary preference", weight: 1.5 },
  { key: "budgetRange", altKey: "budgetRange", label: "Budget range", weight: 2 },
];

const getField = (user, key, altKey) => {
  if (!user) return "";
  const val =
    user.preferences?.[key] ??
    user.profile?.[key] ??
    user[key] ??
    (altKey ? user.preferences?.[altKey] ?? user.profile?.[altKey] ?? user[altKey] : "");
  return val == null ? "" : String(val).trim();
};

export const parseBudgetRange = (userOrRange) => {
  if (!userOrRange) return null;
  if (typeof userOrRange === "object" && (userOrRange.budgetMin || userOrRange.budgetMax)) {
    const min = Number(userOrRange.budgetMin) || 0;
    const max = Number(userOrRange.budgetMax) || min;
    return max > 0 ? [min, max] : null;
  }
  const raw =
    typeof userOrRange === "string"
      ? userOrRange
      : getField(userOrRange, "budgetRange", "budgetRange");
  if (!raw) return null;
  const nums = raw.replace(/,/g, "").match(/\d+(?:\.\d+)?\s*k?/gi) || [];
  const parsed = nums
    .map((x) => parseFloat(x) * (/k/i.test(x) ? 1000 : 1))
    .filter((x) => Number.isFinite(x) && x > 0);
  return parsed.length ? [Math.min(...parsed), Math.max(...parsed)] : null;
};

export const calculateCompatibility = (me, other) => {
  if (!me || !other) {
    return {
      score: 65,
      matchingTraits: [],
      potentialConflicts: [],
      summary: "Complete your preferences for an accurate compatibility score.",
    };
  }

  let points = 0;
  let totalPoints = 0;
  const matchingTraits = [];
  const potentialConflicts = [];

  for (const item of CRITERIA) {
    if (item.key === "budgetRange") {
      const ra = parseBudgetRange(me);
      const rb = parseBudgetRange(other);
      if (ra && rb) {
        totalPoints += item.weight;
        if (Math.min(ra[1], rb[1]) >= Math.max(ra[0], rb[0])) {
          points += item.weight;
          matchingTraits.push(`Compatible budget (${getField(other, "budgetRange") || "within range"})`);
        } else {
          potentialConflicts.push("Budget range mismatch");
        }
      } else if (ra || rb) {
        totalPoints += item.weight;
        points += item.weight * 0.5;
      }
      continue;
    }

    const myVal = getField(me, item.key, item.altKey).toLowerCase();
    const otherVal = getField(other, item.key, item.altKey).toLowerCase();

    if (myVal && otherVal) {
      totalPoints += item.weight;
      if (myVal === otherVal) {
        points += item.weight;
        matchingTraits.push(`${item.label}: ${getField(other, item.key, item.altKey)}`);
      } else if (
        (myVal.includes("moderate") && otherVal.includes("clean")) ||
        (otherVal.includes("moderate") && myVal.includes("clean")) ||
        myVal.includes("flexible") ||
        otherVal.includes("flexible")
      ) {
        points += item.weight * 0.65;
        matchingTraits.push(`Flexible ${item.label.toLowerCase()}`);
      } else {
        potentialConflicts.push(`${item.label}: ${getField(me, item.key, item.altKey)} vs ${getField(other, item.key, item.altKey)}`);
      }
    } else if (myVal || otherVal) {
      totalPoints += item.weight;
      points += item.weight * 0.5;
    }
  }

  const myCollege = (me.profile?.college || me.college || "").trim().toLowerCase();
  const otherCollege = (other.profile?.college || other.college || "").trim().toLowerCase();
  if (myCollege && otherCollege) {
    totalPoints += 2;
    if (myCollege === otherCollege) {
      points += 2;
      matchingTraits.unshift(`Same college (${other.profile?.college || other.college})`);
    }
  } else if (myCollege || otherCollege) {
    totalPoints += 2;
    points += 1;
  }

  const score = totalPoints > 0 ? Math.min(100, Math.max(45, Math.round((points / totalPoints) * 100))) : 50;
  return {
    score,
    matchingTraits,
    potentialConflicts,
    summary:
      matchingTraits.length > 0
        ? `${score}% match — aligned on ${matchingTraits.slice(0, 2).join(" & ")}.`
        : `${score}% match based on available profile details.`,
  };
};
