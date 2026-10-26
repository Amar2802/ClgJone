import User from "../models/User.js";
import Connection from "../models/Connection.js";
import Community from "../models/Community.js";

// In-memory cache for high-traffic platform stats (30-second TTL)
let statsCache = {
  data: null,
  timestamp: 0,
};
const STATS_CACHE_TTL_MS = 30 * 1000;

export const _clearStatsCache = () => {
  statsCache = { data: null, timestamp: 0 };
};

// @desc    Get aggregated platform statistics for dashboard/landing
// @route   GET /api/stats
// @access  Public
export const getPlatformStats = async (req, res, next) => {
  try {
    const now = Date.now();
    // Serve from memory cache if fresh (bypass in test unless requested)
    if (
      req.query?.fresh !== "true" &&
      statsCache.data &&
      now - statsCache.timestamp < STATS_CACHE_TTL_MS
    ) {
      return res.json(statsCache.data);
    }

    const [verifiedStudents, uniqueCampuses, roommateMatches, campusClubs] = await Promise.all([
      // 1. Verified students: genuine verification status only
      User.countDocuments({ verificationStatus: "verified" }),

      // 2. Unique colleges/campuses represented across registered student profiles
      User.distinct("profile.college", {
        "profile.college": { $exists: true, $nin: ["", null] },
      }),

      // 3. Confirmed roommate matches according to the application's existing matching logic (accepted connections)
      Connection.countDocuments({ status: "accepted" }),

      // 4. Actual student clubs / campus hubs
      Community.countDocuments(),
    ]);

    const activeCampusesList = (uniqueCampuses || []).filter(
      (c) => typeof c === "string" && c.trim().length > 0
    );

    const statsData = {
      verifiedStudents: verifiedStudents || 0,
      activeCampuses: activeCampusesList.length,
      // Since no formal institutional partnership accreditation table exists in the database,
      // provide a truthful indicator instead of fabricating partner counts
      partnerCampuses: activeCampusesList.length > 0 ? `${activeCampusesList.length} Active` : "Coming soon",
      partnerCampusesLabel: activeCampusesList.length > 0 ? "Active Campuses" : "Partner Campuses",
      roommateMatches: roommateMatches || 0,
      campusClubs: campusClubs || 0,
    };

    // Update in-memory cache
    statsCache = {
      data: statsData,
      timestamp: Date.now(),
    };

    res.json(statsData);
  } catch (error) {
    next(error);
  }
};
