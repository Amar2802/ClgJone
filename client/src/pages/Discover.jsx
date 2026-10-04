import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { useToast } from "@/hooks/use-toast";
import {
  Search,
  ShieldCheck,
  MapPin,
  GraduationCap,
  Sparkles,
  Bookmark,
  BookmarkCheck,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ConnectionActions from "@/components/ConnectionActions";
import { calcMatch, getConnectionStatus } from "@/utils/utils";

const interestOptions = [
  "All",
  "Coding",
  "Sports",
  "Music",
  "Gaming",
  "Photography",
  "Design",
  "Entrepreneurship",
  "Literature",
  "Fitness",
  "Dance",
];

const yearOptions = ["All", "1st Year", "2nd Year", "3rd Year", "4th Year", "Postgraduate"];

const Discover = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState([]);
  const [connections, setConnections] = useState({ accepted: [], pendingIncoming: [], pendingOutgoing: [] });
  const [savedIds, setSavedIds] = useState([]);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Filters state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCollege, setSelectedCollege] = useState("all");
  const [selectedYear, setSelectedYear] = useState("All");
  const [selectedInterest, setSelectedInterest] = useState("All");
  const [onlyRoommateSeekers, setOnlyRoommateSeekers] = useState(false);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [usersRes, connRes, savedRes] = await Promise.all([
          api.get("/api/users").catch(() => []),
          api.get("/api/connections").catch(() => ({ accepted: [], pendingIncoming: [], pendingOutgoing: [] })),
          api.get("/api/users/saved").catch(() => []),
        ]);

        setStudents(usersRes || []);
        setConnections(connRes || { accepted: [], pendingIncoming: [], pendingOutgoing: [] });
        setSavedIds((savedRes || []).map((p) => (typeof p === "object" ? p._id : p)));
      } catch (err) {
        console.error("Failed to load discovery data:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [user]);

  // Unique colleges for filter dropdown
  const collegeList = useMemo(() => {
    const set = new Set();
    students.forEach((s) => {
      const col = s.profile?.college || s.college;
      if (col) set.add(col.trim());
    });
    return Array.from(set);
  }, [students]);

  // My profile normalized for compatibility
  const myProfile = useMemo(() => {
    if (!user) return null;
    return {
      college: user.profile?.college || "",
      sleep_schedule: user.preferences?.sleepSchedule || user.profile?.sleep_schedule || null,
      cleanliness: user.preferences?.cleanlinessLevel || user.profile?.cleanliness || null,
      study_habits: user.preferences?.studyHabits || user.profile?.study_habits || null,
      smoking_drinking: user.preferences?.smokingPreference || null,
      budgetRange: user.preferences?.budgetRange || null,
      preferredLocation: user.preferences?.preferredLocation || null,
    };
  }, [user]);

  // Filter students
  const filteredStudents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return students
      .filter((s) => s._id !== user?._id)
      .map((s) => {
        const studentProfile = {
          college: s.profile?.college || s.college || "",
          course: s.profile?.course || s.course || "",
          year: s.profile?.year || s.year || "",
          sleep_schedule: s.preferences?.sleepSchedule || s.profile?.sleep_schedule || null,
          cleanliness: s.preferences?.cleanlinessLevel || s.profile?.cleanliness || null,
          study_habits: s.preferences?.studyHabits || s.profile?.study_habits || null,
          smoking_drinking: s.preferences?.smokingPreference || null,
          budgetRange: s.preferences?.budgetRange || null,
          preferredLocation: s.preferences?.preferredLocation || null,
        };
        const match = myProfile ? calcMatch(myProfile, studentProfile) : 75;
        return {
          ...s,
          college: studentProfile.college,
          course: studentProfile.course,
          year: studentProfile.year,
          match,
          interests: s.interests || [],
          location: s.city ? `${s.city}${s.state ? `, ${s.state}` : ""}` : (s.preferences?.preferredLocation || "Campus Area"),
          lookingForRoommate: Boolean(s.preferences?.budgetRange || s.preferences?.sleepSchedule),
        };
      })
      .filter((s) => {
        if (q) {
          const matchName = s.name?.toLowerCase().includes(q);
          const matchCollege = s.college?.toLowerCase().includes(q);
          const matchCourse = s.course?.toLowerCase().includes(q);
          const matchInterests = s.interests?.some((i) => i.toLowerCase().includes(q));
          const matchLocation = s.location?.toLowerCase().includes(q);
          if (!matchName && !matchCollege && !matchCourse && !matchInterests && !matchLocation) {
            return false;
          }
        }

        if (selectedCollege !== "all" && s.college !== selectedCollege) {
          return false;
        }

        if (selectedYear !== "All" && s.year !== selectedYear) {
          return false;
        }

        if (selectedInterest !== "All") {
          const hasInt = s.interests?.some((i) => i.toLowerCase() === selectedInterest.toLowerCase());
          if (!hasInt) return false;
        }

        if (onlyRoommateSeekers && !s.lookingForRoommate) {
          return false;
        }

        return true;
      })
      .sort((a, b) => b.match - a.match);
  }, [students, user, searchQuery, selectedCollege, selectedYear, selectedInterest, onlyRoommateSeekers, myProfile]);


  const handleSendConnection = async (targetUserId) => {
    try {
      setActionLoadingId(targetUserId);
      const res = await api.post("/api/connections/request", { recipientId: targetUserId });
      setConnections((prev) => ({
        ...prev,
        pendingOutgoing: [...(prev.pendingOutgoing || []), res],
      }));
      toast({ title: "Request Sent", description: "Connection request has been sent." });
    } catch (err) {
      toast({ title: "Request Failed", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateConnection = async (connId, status) => {
    try {
      setActionLoadingId(connId);
      await api.patch(`/api/connections/${connId}`, { status });
      const refreshed = await api.get("/api/connections");
      setConnections(refreshed);
      toast({ title: status === "accepted" ? "Connection Accepted!" : "Declined" });
    } catch (err) {
      toast({ title: "Update Failed", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRemoveConnection = async (connId) => {
    try {
      setActionLoadingId(connId);
      await api.delete(`/api/connections/${connId}`);
      const refreshed = await api.get("/api/connections");
      setConnections(refreshed);
      toast({ title: "Connection Request Cancelled" });
    } catch (err) {
      toast({ title: "Failed to cancel", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleBookmark = async (targetUserId) => {
    try {
      const res = await api.post(`/api/users/${targetUserId}/save`);
      setSavedIds((res.savedProfiles || []).map((p) => (typeof p === "object" ? p._id : p)));
      toast({
        title: res.saved ? "Profile Bookmarked" : "Bookmark Removed",
        description: res.saved ? "Saved to your bookmarks." : "Removed from your bookmarks.",
      });
    } catch (err) {
      toast({ title: "Bookmark action failed", description: err.message, variant: "destructive" });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DED7CC] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F1EAE0] text-xs font-semibold text-[#26364A] mb-2">
            <Sparkles className="w-3.5 h-3.5 text-[#C65D3A]" />
            <span>Campus Student Directory</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#26364A]">Discover Students</h1>
          <p className="text-sm text-[#74706A] mt-1">
            Connect with verified classmates, branch peers, and roommate seekers across colleges.
          </p>
        </div>

        <div className="text-xs text-[#74706A] flex items-center gap-2">
          <span className="font-semibold text-[#26364A]">{filteredStudents.length}</span> students available
        </div>
      </div>

      {/* Search and Filters Bar */}
      <div className="bg-white rounded-2xl border border-[#DED7CC] p-4 sm:p-5 shadow-card space-y-4">
        {/* Search Row */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#74706A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, branch, college, interests, or location..."
              className="w-full pl-10 pr-4 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-sm text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#74706A] hover:text-[#242424]"
              >
                Clear
              </button>
            )}
          </div>

          <Button
            variant="outline"
            onClick={() => setShowFiltersMobile(!showFiltersMobile)}
            className="sm:hidden flex items-center gap-2 justify-center"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Filter Criteria</span>
          </Button>
        </div>

        {/* Detailed Filters (Always visible on desktop, toggleable on mobile) */}
        <div className={`space-y-4 pt-3 border-t border-[#DED7CC]/60 ${showFiltersMobile ? "block" : "hidden sm:block"}`}>
          {/* Dropdown filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* College select */}
            <div>
              <label className="block text-xs font-semibold text-[#74706A] uppercase tracking-wider mb-1">
                College / Campus
              </label>
              <select
                value={selectedCollege}
                onChange={(e) => setSelectedCollege(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
              >
                <option value="all">All Colleges & Campuses</option>
                {collegeList.map((col) => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
            </div>

            {/* Academic Year select */}
            <div>
              <label className="block text-xs font-semibold text-[#74706A] uppercase tracking-wider mb-1">
                Academic Year
              </label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
              >
                {yearOptions.map((yr) => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            </div>

            {/* Roommate toggle */}
            <div className="flex flex-col justify-end">
              <label className="flex items-center gap-2.5 p-2 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl cursor-pointer hover:bg-[#F1EAE0] transition-colors">
                <input
                  type="checkbox"
                  checked={onlyRoommateSeekers}
                  onChange={(e) => setOnlyRoommateSeekers(e.target.checked)}
                  className="rounded text-[#C65D3A] focus:ring-[#C65D3A] w-4 h-4"
                />
                <span className="text-xs font-semibold text-[#26364A]">Looking for Roommates Only</span>
              </label>
            </div>
          </div>

          {/* Interest Chips */}
          <div>
            <label className="block text-xs font-semibold text-[#74706A] uppercase tracking-wider mb-2">
              Filter by Interest
            </label>
            <div className="flex flex-wrap gap-1.5">
              {interestOptions.map((opt) => {
                const active = selectedInterest === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSelectedInterest(opt)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                      active
                        ? "bg-[#C65D3A] text-white"
                        : "bg-[#F1EAE0] text-[#26364A] hover:bg-[#DED7CC]"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Students Directory Grid */}
      {loading ? (
        <div className="py-24 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#74706A]">Loading student profiles...</p>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DED7CC] p-12 text-center space-y-3 max-w-lg mx-auto">
          <GraduationCap className="w-12 h-12 text-[#74706A]/40 mx-auto" />
          <h3 className="font-display font-bold text-lg text-[#26364A]">No students found</h3>
          <p className="text-sm text-[#74706A]">
            We couldn't find students matching your current search and filters. Try resetting the filters or searching for another keyword.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery("");
              setSelectedCollege("all");
              setSelectedYear("All");
              setSelectedInterest("All");
              setOnlyRoommateSeekers(false);
            }}
            className="mt-2"
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredStudents.map((student) => {
            const conn = getConnectionStatus(connections, student._id);
            const isSaved = savedIds.includes(student._id);
            const isVerified = student.verificationStatus === "verified";
            const isLoadingAction = actionLoadingId === student._id || actionLoadingId === conn.id;

            return (
              <div
                key={student._id}
                className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-card hover:border-[#C65D3A]/40 transition-all duration-150 flex flex-col justify-between"
              >
                <div>
                  {/* Top card bar: Verification, Match & Bookmark */}
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-1.5">
                      {isVerified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#66856A]/10 text-[#66856A] text-[11px] font-semibold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FAF7F2] border border-[#DED7CC] text-[#74706A] text-[11px] font-medium">
                          Student
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-[#FAF7F2] border border-[#DED7CC] text-[11px] font-semibold text-[#26364A]">
                        {student.match}% Match
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(student._id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        isSaved ? "text-[#C65D3A] bg-[#C65D3A]/10" : "text-[#74706A] hover:bg-[#F1EAE0]"
                      }`}
                      title={isSaved ? "Remove bookmark" : "Save student profile"}
                    >
                      {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                    </button>
                  </div>

                  {/* Student Identity */}
                  <div
                    onClick={() => navigate(`/profile?id=${student._id}`)}
                    className="flex items-start gap-3.5 cursor-pointer group"
                  >
                    {student.profileImage ? (
                      <img
                        src={student.profileImage}
                        alt={student.name}
                        className="w-14 h-14 rounded-2xl object-cover border border-[#DED7CC] shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#26364A] text-white font-bold text-base flex items-center justify-center shrink-0">
                        {student.name?.[0]?.toUpperCase() || "S"}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h3 className="font-display font-bold text-base text-[#26364A] group-hover:text-[#C65D3A] transition-colors truncate">
                        {student.name}
                      </h3>
                      <p className="text-xs text-[#74706A] truncate mt-0.5">
                        {student.college || "University Student"}
                      </p>
                      <p className="text-[11px] font-medium text-[#C65D3A] truncate mt-0.5">
                        {student.course || "Undergraduate"} {student.year ? `• ${student.year}` : ""}
                      </p>
                    </div>
                  </div>

                  {/* Location & Roommate badge */}
                  <div className="mt-4 pt-3 border-t border-[#DED7CC]/60 flex items-center justify-between text-xs text-[#74706A]">
                    <span className="flex items-center gap-1 truncate">
                      <MapPin className="w-3.5 h-3.5 text-[#74706A]" />
                      <span className="truncate">{student.location}</span>
                    </span>
                    {student.lookingForRoommate && (
                      <span className="px-2 py-0.5 bg-[#D6A84F]/15 text-[#8C6B1C] font-semibold text-[10px] rounded-md shrink-0">
                        Roommate Seeker
                      </span>
                    )}
                  </div>

                  {/* Interests tags */}
                  {student.interests?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {student.interests.slice(0, 3).map((item, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 bg-[#F1EAE0] text-[#26364A] rounded-md text-[11px] font-medium"
                        >
                          {item}
                        </span>
                      ))}
                      {student.interests.length > 3 && (
                        <span className="px-1.5 py-0.5 text-[10px] text-[#74706A]">
                          +{student.interests.length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Action Buttons */}
                <ConnectionActions
                  conn={conn}
                  studentId={student._id}
                  isLoadingAction={isLoadingAction}
                  onSend={handleSendConnection}
                  onUpdate={handleUpdateConnection}
                  onRemove={handleRemoveConnection}
                  onChat={() => navigate(`/chat?to=${student._id}&mode=personal`)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Discover;
