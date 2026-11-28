import { getFirestoreDb } from "../config/firebaseAdmin.js";

let statsCache = {
  data: null,
  timestamp: 0,
};
const STATS_CACHE_TTL_MS = 30 * 1000;

export const _clearStatsCache = () => {
  statsCache = { data: null, timestamp: 0 };
};

export const getPlatformStats = async (req, res, next) => {
  try {
    const now = Date.now();
    if (
      req.query?.fresh !== "true" &&
      statsCache.data &&
      now - statsCache.timestamp < STATS_CACHE_TTL_MS
    ) {
      return res.json(statsCache.data);
    }

    const db = getFirestoreDb();
    const [usersSnap, acceptedConnSnap, communitiesSnap] = await Promise.all([
      db.collection("users").get(),
      db.collection("connections").where("status", "==", "accepted").get(),
      db.collection("communities").get(),
    ]);

    let verifiedStudents = 0;
    const campusSet = new Set();

    usersSnap.docs.forEach((doc) => {
      const data = doc.data() || {};
      if (data.verificationStatus === "verified") {
        verifiedStudents += 1;
      }
      const college = (data.profile?.college || "").trim();
      if (college) {
        campusSet.add(college);
      }
    });

    const activeCampusesCount = campusSet.size;
    const statsData = {
      verifiedStudents,
      activeCampuses: activeCampusesCount,
      partnerCampuses: activeCampusesCount > 0 ? `${activeCampusesCount} Active` : "Coming soon",
      partnerCampusesLabel: activeCampusesCount > 0 ? "Active Campuses" : "Partner Campuses",
      roommateMatches: acceptedConnSnap.size,
      campusClubs: communitiesSnap.size,
    };

    statsCache = {
      data: statsData,
      timestamp: Date.now(),
    };

    res.json(statsData);
  } catch (error) {
    next(error);
  }
};
