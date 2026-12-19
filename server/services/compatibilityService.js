// Centralized deterministic roommate compatibility scoring & filter extraction.
// Used by Flux AI tools, roommate recommendations, and mirrored on the frontend.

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

const budgetsOverlap = (a, b) => {
  const ra = parseBudgetRange(a);
  const rb = parseBudgetRange(b);
  if (!ra || !rb) return null;
  const overlap = Math.min(ra[1], rb[1]) >= Math.max(ra[0], rb[0]);
  return overlap;
};

export const calculateCompatibility = (me, other) => {
  if (!me || !other) {
    return {
      score: 65,
      matchingTraits: [],
      potentialConflicts: [],
      summary: "Complete your preferences to get an accurate compatibility breakdown.",
    };
  }

  let points = 0;
  let totalPoints = 0;
  const matchingTraits = [];
  const potentialConflicts = [];

  for (const item of CRITERIA) {
    if (item.key === "budgetRange") {
      const overlap = budgetsOverlap(me, other);
      const myBudget = getField(me, "budgetRange");
      const otherBudget = getField(other, "budgetRange");
      if (overlap === true) {
        totalPoints += item.weight;
        points += item.weight;
        matchingTraits.push(`Compatible budget (${otherBudget || "within range"})`);
      } else if (overlap === false) {
        totalPoints += item.weight;
        potentialConflicts.push(`Budget mismatch (${myBudget || "yours"} vs ${otherBudget || "theirs"})`);
      } else if (myBudget || otherBudget) {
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
        matchingTraits.push(`Flexible ${item.label.toLowerCase()} (${getField(other, item.key, item.altKey)})`);
      } else {
        potentialConflicts.push(
          `${item.label}: you prefer "${getField(me, item.key, item.altKey)}" vs their "${getField(other, item.key, item.altKey)}"`
        );
      }
    } else if (myVal || otherVal) {
      totalPoints += item.weight;
      points += item.weight * 0.5;
    }
  }

  // College affinity bonus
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

  // Shared interests bonus
  const myInterests = new Set(
    [...(me.interests || []), ...(me.preferences?.interests || [])].map((s) => String(s).toLowerCase().trim()).filter(Boolean)
  );
  const sharedInterests = [...(other.interests || []), ...(other.preferences?.interests || [])]
    .filter((s) => myInterests.has(String(s).toLowerCase().trim()));
  if (sharedInterests.length > 0) {
    totalPoints += 1;
    points += 1;
    matchingTraits.push(`Shared interests: ${sharedInterests.slice(0, 3).join(", ")}`);
  }

  const score = totalPoints > 0 ? Math.min(100, Math.max(45, Math.round((points / totalPoints) * 100))) : 50;
  const summary =
    matchingTraits.length > 0
      ? `${score}% match — aligned on ${matchingTraits.slice(0, 2).join(" & ")}.`
      : `${score}% match based on available profile details.`;

  return {
    score,
    matchingTraits,
    potentialConflicts,
    summary,
  };
};

export const extractRoommateFiltersFromQuery = (query = "", currentUser = null) => {
  const q = String(query || "").replace(/,/g, "").toLowerCase();
  const filters = {};

  // Budget extraction (e.g., "under 7000", "below ₹8,500", "under 7k")
  const budgetMatch = q.match(/(?:under|below|max|upto|up to|less than|within)\s*₹?\s*(\d+(?:\.\d+)?)\s*(k)?/i);
  if (budgetMatch) {
    const val = parseFloat(budgetMatch[1]) * (budgetMatch[2] ? 1000 : 1);
    if (Number.isFinite(val) && val > 0) filters.maxBudget = val;
  }

  if (/\b(my college|same college|from my campus)\b/i.test(q) && currentUser?.profile?.college) {
    filters.college = currentUser.profile.college;
  }

  if (/\b(early bird|morning|wake early)\b/i.test(q)) filters.sleepSchedule = "early";
  else if (/\b(night owl|late night|sleep late)\b/i.test(q)) filters.sleepSchedule = "night";
  else if (/\b(similar sleep|same sleep)\b/i.test(q) && currentUser?.preferences?.sleepSchedule) {
    filters.sleepSchedule = currentUser.preferences.sleepSchedule;
  }

  if (/\b(veg|vegetarian)\b/i.test(q)) filters.dietaryPreference = "veg";
  if (/\b(non[- ]?smoking|no smoking|non smoker)\b/i.test(q)) filters.smokingPreference = "no";
  if (/\b(verified)\b/i.test(q)) filters.verifiedOnly = true;

  const topMatch = q.match(/\btop\s*(\d+)\b/i);
  if (topMatch) {
    filters.limit = Math.min(Math.max(parseInt(topMatch[1], 10) || 5, 1), 10);
  }

  return filters;
};
