import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";
import { subscribeToRoommates } from "@/services/firestore/roommates";
import {
  useUsersQuery,
  useConnectionsQuery,
  useSavedProfilesQuery,
  useToggleSaveMutation,
  useConnectionMutation,
} from "@/hooks/useAppData";
import {
  Users,
  ShieldCheck,
  MapPin,
  Bookmark,
  BookmarkCheck,
  Loader2,
  Home,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getConnectionStatus } from "@/utils/helpers";
import ConnectionActions from "@/components/ConnectionActions";
import { CollegeSearch, collegeMatches } from "@/components/CollegeSearch";

const budgetOptions = [
  { label: "All Budgets", value: "all" },
  { label: "Under ₹6,000", value: "under_6k" },
  { label: "₹6,000 - ₹10,000", value: "6k_10k" },
  { label: "₹10,000 - ₹15,000", value: "10k_15k" },
  { label: "₹15,000+", value: "above_15k" },
];

// "₹5000 - ₹10000" -> [5000, 10000]
const budgetNumbers = (c) => {
  if (c.budgetMax || c.budgetMin) return [Number(c.budgetMin) || 0, Number(c.budgetMax) || Number(c.budgetMin) || 0];
  const n = String(c.preferences?.budgetRange || "").replace(/,/g, "").match(/\d+(?:\.\d+)?\s*k?/gi) || [];
  const v = n.map((x) => parseFloat(x) * (/k/i.test(x) ? 1000 : 1)).filter((x) => x > 0);
  return v.length ? [Math.min(...v), Math.max(...v)] : null;
};
const BUDGET_RANGES = { under_6k: [0, 6000], "6k_10k": [6000, 10000], "10k_15k": [10000, 15000], above_15k: [15000, 1e9] };
const YEAR_WORDS = { 1: /1|first|fresh/, 2: /2|second|sophomore/, 3: /3|third|junior/, 4: /4|fourth|final|senior/, pg: /pg|post|master|mba|mca|m\.?tech|graduate/ };

const sleepOptions = ["All", "Early Bird", "Night Owl", "Flexible"];
const cleanlinessOptions = ["All", "Clean & Tidy", "Moderate", "Relaxed"];

const calcCompatibility = (me, other) => {
  if (!me) return 70;
  let points = 0;
  let totalPoints = 0;

  // Key roommate metrics
  const criteria = [
    { key: "sleepSchedule", weight: 2 },
    { key: "cleanlinessLevel", weight: 2 },
    { key: "studyHabits", weight: 1.5 },
    { key: "smokingPreference", weight: 2 },
    { key: "drinkingPreference", weight: 1 },
    { key: "guestPolicy", weight: 1.5 },
    { key: "petsPreference", weight: 1 },
    { key: "budgetRange", weight: 2 },
  ];

  for (const item of criteria) {
    totalPoints += item.weight;
    const myVal = (me.preferences?.[item.key] || me.profile?.[item.key] || "").toString().toLowerCase();
    const otherVal = (other.preferences?.[item.key] || other.profile?.[item.key] || "").toString().toLowerCase();

    if (myVal && otherVal) {
      if (myVal === otherVal) {
        points += item.weight;
      } else if (
        (myVal.includes("moderate") && otherVal.includes("clean")) ||
        (myVal.includes("flexible") || otherVal.includes("flexible"))
      ) {
        points += item.weight * 0.6;
      }
    } else {
      points += item.weight * 0.5; // neutral baseline if unstated
    }
  }

  // College affinity bonus
  totalPoints += 2;
  const myCollege = (me.profile?.college || me.college || "").toLowerCase();
  const otherCollege = (other.profile?.college || other.college || "").toLowerCase();
  if (myCollege && otherCollege && myCollege === otherCollege) {
    points += 2;
  } else {
    points += 1;
  }

  return Math.min(99, Math.max(55, Math.round((points / totalPoints) * 100)));
};

const INDIAN_STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra",
  "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

const Roommates = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [firestoreRoommates, setFirestoreRoommates] = useState([]);

  useEffect(() => {
    const unsub = subscribeToRoommates(
      (profiles) => {
        setFirestoreRoommates(profiles || []);
      },
      (err) => console.warn("[Firestore Roommates] Live sync fallback:", err)
    );
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  // Cached data queries
  const { data: candidates = [], isLoading: loadingCandidates } = useUsersQuery();
  const { data: connections = { accepted: [], pendingIncoming: [], pendingOutgoing: [] } } = useConnectionsQuery();
  const { data: savedIds = [] } = useSavedProfilesQuery();
  const toggleSaveMutation = useToggleSaveMutation();
  const connectionMutation = useConnectionMutation();

  // Combine and deduplicate candidates from API and Firestore
  const allCandidates = useMemo(() => {
    const map = new Map();
    candidates.forEach((c) => {
      const id = c.uid || c._id || c.id;
      if (id) map.set(id.toString(), c);
    });
    firestoreRoommates.forEach((fr) => {
      const id = fr.userId || fr.uid || fr._id;
      if (id && (!user || (id !== user.uid && id !== user._id))) {
        if (!map.has(id.toString())) {
          map.set(id.toString(), fr);
        } else {
          map.set(id.toString(), { ...map.get(id.toString()), ...fr });
        }
      }
    });
    return Array.from(map.values());
  }, [candidates, firestoreRoommates, user]);

  // Filters
  const [searchArea, setSearchArea] = useState("");
  const [selectedBudget, setSelectedBudget] = useState("all");
  const [selectedSleep, setSelectedSleep] = useState("All");
  const [selectedCleanliness, setSelectedCleanliness] = useState("All");
  const [selectedCollege, setSelectedCollege] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [stateOfPlace, setStateOfPlace] = useState({});
  const [selectedGender, setSelectedGender] = useState("any");
  const [selectedYear, setSelectedYear] = useState("any");
  const [nonSmoker, setNonSmoker] = useState(false);
  const [nonDrinker, setNonDrinker] = useState(false);
  const activeFilters = [searchArea, selectedCollege, selectedState, selectedBudget !== "all", selectedSleep !== "All",
    selectedCleanliness !== "All", selectedGender !== "any", selectedYear !== "any", nonSmoker, nonDrinker].filter(Boolean).length;
  const clearFilters = () => {
    setSearchArea("");
    setSelectedCollege("");
    setSelectedState("");
    setSelectedBudget("all");
    setSelectedSleep("All");
    setSelectedCleanliness("All");
    setSelectedGender("any");
    setSelectedYear("any");
    setNonSmoker(false);
    setNonDrinker(false);
  };

  const loading = loadingCandidates && candidates.length === 0;

  // Compatibility ranking and filtering
  const processedRoommates = useMemo(() => {
    const currentUserId = user?.uid || user?._id;
    return allCandidates
      .filter((c) => (c.uid || c._id) !== currentUserId)
      .map((c) => {
        const compatibility = calcCompatibility(user, c);
        const budget = c.preferences?.budgetRange || "Flexible";
        const sleep = c.preferences?.sleepSchedule || c.profile?.sleep_schedule || "Flexible";
        const cleanliness = c.preferences?.cleanlinessLevel || c.profile?.cleanliness || "Moderate";
        const location = c.preferences?.preferredLocation || c.city || "Near Campus";
        const moveIn = c.preferences?.moveInDate || "Immediate";

        return {
          ...c,
          compatibility,
          budget,
          sleep,
          cleanliness,
          location,
          moveIn,
          college: c.profile?.college || c.college || "University Student",
          course: c.profile?.course || c.course || "Undergraduate",
          year: c.profile?.year || c.year || "",
        };
      })
      .filter((c) => {
        if (searchArea) {
          const q = searchArea.toLowerCase().trim();
          const matchLoc = c.location.toLowerCase().includes(q);
          const matchName = c.name?.toLowerCase().includes(q);
          const matchCol = c.college.toLowerCase().includes(q);
          if (!matchLoc && !matchName && !matchCol) return false;
        }

        if (selectedCollege && !collegeMatches(c.college, selectedCollege)) return false;

        if (selectedState && !selectedCollege) {
          // state worked out from the student's city / area / college (official list)
          const places = [c.city, c.area, c.location, c.college].filter(Boolean);
          const found = places.map((p) => stateOfPlace[p]).find(Boolean);
          const text = places.join(" ").toLowerCase();
          if (found !== selectedState && !text.includes(selectedState.toLowerCase())) return false;
        }

        if (selectedBudget !== "all") {
          // budget ranges must overlap (was a text guess before)
          const nums = budgetNumbers(c);
          const [lo, hi] = BUDGET_RANGES[selectedBudget];
          if (!nums || nums[1] < lo || nums[0] > hi) return false;
        }

        if (selectedGender !== "any") {
          const g = String(c.profile?.gender || c.gender || "").toLowerCase();
          if (g !== selectedGender) return false;
        }

        if (selectedYear !== "any" && !YEAR_WORDS[selectedYear].test(String(c.year).toLowerCase())) return false;

        const smoke = String(c.preferences?.smokingPreference || c.smoking || "").toLowerCase();
        if (nonSmoker && smoke && !/^(no|non)/.test(smoke)) return false;
        const drink = String(c.preferences?.drinkingPreference || c.drinking || "").toLowerCase();
        if (nonDrinker && drink && !/^(no|non)/.test(drink)) return false;

        if (selectedSleep !== "All") {
          if (!c.sleep.toLowerCase().includes(selectedSleep.toLowerCase())) return false;
        }

        if (selectedCleanliness !== "All") {
          if (!c.cleanliness.toLowerCase().includes(selectedCleanliness.toLowerCase())) return false;
        }

        return true;
      })
      .sort((a, b) => b.compatibility - a.compatibility);
  }, [allCandidates, user, searchArea, selectedBudget, selectedSleep, selectedCleanliness, selectedCollege, selectedState, stateOfPlace,
      selectedGender, selectedYear, nonSmoker, nonDrinker]);

  // Look up which state each student's places are in (once per list)
  useEffect(() => {
    const names = [...new Set(allCandidates.flatMap((c) =>
      [c.city, c.area, c.preferences?.preferredLocation, c.profile?.college || c.college].filter((x) => x && String(x).trim())
    ))].slice(0, 200);
    if (!names.length) return;
    let cancelled = false;
    api.get(`/api/colleges/state-of?names=${encodeURIComponent(names.join("|"))}`)
      .then((r) => !cancelled && setStateOfPlace(r?.states || {}))
      .catch(() => {});
    return () => { cancelled = true; };
  }, [allCandidates]);

  const handleSendConnection = async (targetUserId) => {
    if (!targetUserId || actionLoadingId) return;
    try {
      setActionLoadingId(targetUserId);
      await connectionMutation.mutateAsync({ action: "request", targetUserId });
      toast({ title: "Connection Request Sent", description: "Waiting for student to accept." });
    } catch (err) {
      toast({ title: "Failed to send request", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateConnection = async (connId, status) => {
    if (!connId || actionLoadingId) return;
    try {
      setActionLoadingId(connId);
      await connectionMutation.mutateAsync({ action: "update", connectionId: connId, status });
      toast({ title: status === "accepted" ? "Roommate Connection Accepted!" : "Request Declined" });
    } catch (err) {
      toast({ title: "Action failed", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRemoveConnection = async (connId) => {
    if (!connId || actionLoadingId) return;
    try {
      setActionLoadingId(connId);
      await connectionMutation.mutateAsync({ action: "cancel", connectionId: connId });
      toast({ title: "Connection Request Cancelled" });
    } catch (err) {
      toast({ title: "Failed to remove", description: err.message, variant: "destructive" });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleBookmark = async (targetUserId) => {
    try {
      const isSaved = savedIds.includes(targetUserId);
      toggleSaveMutation.mutate(targetUserId);
      toast({
        title: !isSaved ? "Roommate Saved" : "Bookmark Removed",
        description: !isSaved ? "Added to your saved roommates list." : "Removed from saved roommates.",
      });
    } catch (err) {
      toast({ title: "Bookmark failed", description: err.message, variant: "destructive" });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DED7CC] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F1EAE0] text-xs font-semibold text-[#26364A] mb-2">
            <Users className="w-3.5 h-3.5 text-[#C65D3A]" />
            <span>Roommate Compatibility Engine</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#26364A]">Find a Compatible Roommate</h1>
          <p className="text-sm text-[#74706A] mt-1">
            Compare living habits, budget ranges, and study routines to find a flatmate you'll actually enjoy living with.
          </p>
        </div>

        {/* My Preference Pill */}
        <div className="bg-white border border-[#DED7CC] rounded-2xl p-3 flex items-center gap-3 shadow-card">
          <div className="w-9 h-9 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex items-center justify-center text-[#C65D3A]">
            <Home className="w-4 h-4" />
          </div>
          <div className="text-xs">
            <span className="text-[#74706A] block">My Roommate Preferences</span>
            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
              <span className="font-semibold text-[#26364A]">
                {user?.preferences?.budgetRange || "Flexible Budget"}
              </span>
              {user?.accommodationIntent?.includes("roommate") && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#26364A] text-white">
                  Roommate Seeker
                </span>
              )}
              {user?.accommodationIntent?.includes("room") && (
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#C65D3A] text-white">
                  Room Seeker
                </span>
              )}
            </div>
          </div>
          <button
            onClick={() => navigate("/edit-profile")}
            className="text-xs font-semibold text-[#C65D3A] hover:underline ml-2 cursor-pointer"
          >
            Edit
          </button>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="bg-white rounded-2xl border border-[#DED7CC] p-4 sm:p-5 shadow-card space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          {/* Location / Area Search */}
          <div className="relative">
            <MapPin className="w-4 h-4 text-[#74706A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchArea}
              onChange={(e) => setSearchArea(e.target.value)}
              placeholder="Filter by area or city..."
              className="w-full pl-10 pr-4 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            />
          </div>

          {/* State */}
          <select
            value={selectedState}
            onChange={(e) => setSelectedState(e.target.value)}
            className="w-full px-3 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
          >
            <option value="">Any state</option>
            {INDIAN_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
          </select>

          {/* College (official AISHE list) */}
          <CollegeSearch value={selectedCollege} onChange={setSelectedCollege} state={selectedState}
            onSelect={(o) => !selectedState && setSelectedState(o.state)} placeholder="Any college in India" />

          {/* Budget filter */}
          <div>
            <select
              value={selectedBudget}
              onChange={(e) => setSelectedBudget(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            >
              {budgetOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Sleep Schedule filter */}
          <div>
            <select
              value={selectedSleep}
              onChange={(e) => setSelectedSleep(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            >
              <option value="All">All Sleep Habits</option>
              {sleepOptions.filter((x) => x !== "All").map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>

          {/* Cleanliness filter */}
          <div>
            <select
              value={selectedCleanliness}
              onChange={(e) => setSelectedCleanliness(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            >
              <option value="All">All Cleanliness Levels</option>
              {cleanlinessOptions.filter((x) => x !== "All").map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {[["any", "Any gender"], ["male", "Male"], ["female", "Female"]].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setSelectedGender(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${selectedGender === v ? "bg-[#26364A] text-white" : "bg-[#FAF7F2] border border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"}`}>
              {l}
            </button>
          ))}
          <span className="w-px h-5 bg-[#DED7CC] mx-1" />
          {[["any", "Any year"], ["1", "1st"], ["2", "2nd"], ["3", "3rd"], ["4", "4th"], ["pg", "PG"]].map(([v, l]) => (
            <button key={v} type="button" onClick={() => setSelectedYear(v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${selectedYear === v ? "bg-[#26364A] text-white" : "bg-[#FAF7F2] border border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"}`}>
              {l}
            </button>
          ))}
          <span className="w-px h-5 bg-[#DED7CC] mx-1" />
          <label className="flex items-center gap-1.5 text-xs text-[#26364A] cursor-pointer">
            <input type="checkbox" checked={nonSmoker} onChange={(e) => setNonSmoker(e.target.checked)} className="accent-[#C65D3A]" />
            Non-smoker
          </label>
          <label className="flex items-center gap-1.5 text-xs text-[#26364A] cursor-pointer">
            <input type="checkbox" checked={nonDrinker} onChange={(e) => setNonDrinker(e.target.checked)} className="accent-[#C65D3A]" />
            Non-drinker
          </label>
          <span className="ml-auto text-xs text-[#74706A]">
            {processedRoommates.length} match{processedRoommates.length === 1 ? "" : "es"}
            {activeFilters > 0 && (
              <button type="button" onClick={clearFilters} className="ml-2 font-semibold text-[#C65D3A] hover:text-[#A94A2D]">
                Clear all ({activeFilters})
              </button>
            )}
          </span>
        </div>
      </div>

      {/* Roommates Grid */}
      {loading ? (
        <div className="py-24 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#74706A]">Analyzing roommate compatibility scores...</p>
        </div>
      ) : processedRoommates.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DED7CC] p-12 text-center space-y-3 max-w-lg mx-auto">
          <Users className="w-12 h-12 text-[#74706A]/40 mx-auto" />
          <h3 className="font-display font-bold text-lg text-[#26364A]">No roommate matches found</h3>
          <p className="text-sm text-[#74706A]">
            Try loosening your preferred location or sleep habit filters to discover more students.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={clearFilters}
          >
            Clear Filters
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {processedRoommates.map((student) => {
            const conn = getConnectionStatus(connections, student._id);
            const isSaved = savedIds.includes(student._id);
            const isVerified = student.verificationStatus === "verified";
            const isLoadingAction = Boolean(
              actionLoadingId && (actionLoadingId === student._id || (conn.id && actionLoadingId === conn.id))
            );

            return (
              <div
                key={student._id}
                className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-card hover:border-[#C65D3A]/40 transition-all duration-150 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  {/* Top Bar: Compatibility Callout & Bookmark */}
                  <div className="flex items-center justify-between pb-3 border-b border-[#DED7CC]/60">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-base text-[#26364A]">
                        {student.compatibility}% compatible
                      </span>
                      {student.compatibility >= 88 && (
                        <span className="w-2 h-2 rounded-full bg-[#D6A84F]" title="High Compatibility"></span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleBookmark(student._id)}
                      className={`p-1.5 rounded-lg transition-colors ${
                        isSaved ? "text-[#C65D3A] bg-[#C65D3A]/10" : "text-[#74706A] hover:bg-[#F1EAE0]"
                      }`}
                      title={isSaved ? "Remove from saved" : "Save roommate"}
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
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-display font-bold text-base text-[#26364A] group-hover:text-[#C65D3A] transition-colors truncate">
                          {student.name}
                        </h3>
                        {isVerified && <ShieldCheck className="w-4 h-4 text-[#66856A]" />}
                      </div>
                      <p className="text-xs text-[#74706A] truncate mt-0.5">{student.college}</p>
                      <p className="text-[11px] font-medium text-[#C65D3A] truncate mt-0.5">
                        {student.course} {student.year ? `• ${student.year}` : ""}
                      </p>
                      {student.accommodationIntent?.includes("roommate") && (
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-[#26364A] text-white">
                          Has Room • Needs Roommate
                        </span>
                      )}
                      {student.accommodationIntent?.includes("room") && !student.accommodationIntent?.includes("roommate") && (
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-[#EAE2D7] text-[#26364A]">
                          Needs Room / PG
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Roommate Details Matrix */}
                  <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#DED7CC] grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[#74706A] text-[11px] block">Budget Range</span>
                      <span className="font-semibold text-[#26364A] truncate block">{student.budget}</span>
                    </div>
                    <div>
                      <span className="text-[#74706A] text-[11px] block">Preferred Area</span>
                      <span className="font-semibold text-[#26364A] truncate block">{student.location}</span>
                    </div>
                    <div>
                      <span className="text-[#74706A] text-[11px] block">Sleep Routine</span>
                      <span className="font-medium text-[#242424] truncate block">{student.sleep}</span>
                    </div>
                    <div>
                      <span className="text-[#74706A] text-[11px] block">Cleanliness</span>
                      <span className="font-medium text-[#242424] truncate block">{student.cleanliness}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions */}
                <ConnectionActions
                  conn={conn}
                  studentId={student._id}
                  isLoadingAction={isLoadingAction}
                  onSend={handleSendConnection}
                  onUpdate={handleUpdateConnection}
                  onRemove={handleRemoveConnection}
                  onChat={() => navigate(`/chat?to=${student._id}&mode=personal`)}
                  connectedLabel="Connected Roommate"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Roommates;
