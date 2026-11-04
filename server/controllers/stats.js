import userRepository from "../repositories/userRepository.js";
import connectionRepository from "../repositories/connectionRepository.js";
import communityRepository from "../repositories/communityRepository.js";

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
    if (
      req.query?.fresh !== "true" &&
      statsCache.data &&
      now - statsCache.timestamp < STATS_CACHE_TTL_MS
    ) {
      return res.json(statsCache.data);
    }

    const [verifiedStudents, uniqueCampuses, roommateMatches, campusClubs] = await Promise.all([
      userRepository.count({ verificationStatus: "verified" }),
      userRepository.distinctColleges(),
      connectionRepository.count({ status: "accepted" }),
      communityRepository.count(),
    ]);

    const activeCampusesList = (uniqueCampuses || []).filter(
      (c) => typeof c === "string" && c.trim().length > 0
    );

    const statsData = {
      verifiedStudents: verifiedStudents || 0,
      activeCampuses: activeCampusesList.length,
      partnerCampuses: activeCampusesList.length > 0 ? `${activeCampusesList.length} Active` : "Coming soon",
      partnerCampusesLabel: activeCampusesList.length > 0 ? "Active Campuses" : "Partner Campuses",
      roommateMatches: roommateMatches || 0,
      campusClubs: campusClubs || 0,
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
