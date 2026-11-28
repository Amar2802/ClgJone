import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Bell,
  Home,
  MessageCircle,
  Search,
  User,
  Users,
  Calendar,
  Plus,
  Clock,
  Loader2,
  UserCheck,
  Bookmark,
  Check,
  X,
  UserPlus,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { markUiNotificationRead, markAllUiNotificationsRead } from "@/services/firestore/notifications";
import { useToast } from "@/hooks/useToast";
import {
  useUsersQuery,
  useConnectionsQuery,
  useSavedProfilesQuery,
  useNotificationsQuery,
  useEventsQuery,
  useStatsQuery,
  useToggleSaveMutation,
  useConnectionMutation,
  QUERY_KEYS,
} from "@/hooks/useAppData";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { CampusMapModal } from "@/components/CampusMapModal";
import { StudentVerificationModal } from "@/components/StudentVerificationModal";
import { DashboardSidebar } from "@/components/DashboardSidebar";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ProfileCompletionCard } from "@/components/ProfileCompletionCard";
import { MatchCard } from "@/components/MatchCard";
import { EventCard } from "@/components/EventCard";
import { LiveEventsSection } from "@/components/LiveEventsSection";
import { DashboardSkeleton } from "@/components/LoadingSkeleton";
import { calcMatch, getInitials, getConnectionStatus } from "@/utils/helpers";

const getTraits = (profile) =>
  [profile.sleep_schedule, profile.cleanliness, profile.study_habits].filter(Boolean);

const mobileNavItems = [
  { key: "overview", label: "Overview", icon: Home },
  { key: "roommates", label: "Roommates", icon: Users },
  { key: "connections", label: "Connections", icon: UserCheck },
  { key: "events", label: "Events", icon: Calendar },
  { key: "chats", label: "Chats", icon: MessageCircle },
  { key: "notifications", label: "Notifications", icon: Bell },
  { key: "profile", label: "Profile", icon: User },
];

const Dashboard = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [section, setSection] = useState(tabParam || "overview");

  useEffect(() => {
    if (tabParam) {
      setSection(tabParam);
    }
  }, [tabParam]);

  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventDescription, setEventDescription] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventLocation, setEventLocation] = useState("");
  const [eventSubmitting, setEventSubmitting] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [activeConnectionTab, setActiveConnectionTab] = useState("all");
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Cached data queries
  const { data: allUsers = [], isLoading: loadingUsers } = useUsersQuery();
  const { data: notificationData } = useNotificationsQuery();
  const { data: eventData = [] } = useEventsQuery();
  const { data: connectionData } = useConnectionsQuery();
  const { data: savedProfileIds = [] } = useSavedProfilesQuery();
  const { data: stats } = useStatsQuery();
  const toggleSaveMutation = useToggleSaveMutation();
  const connectionMutation = useConnectionMutation();

  const connections = useMemo(() => connectionData || { accepted: [], pendingIncoming: [], pendingOutgoing: [] }, [connectionData]);
  const notifications = useMemo(() => notificationData?.notifications || [], [notificationData]);
  const unreadCount = notificationData?.unreadCount || 0;
  const events = useMemo(() => eventData || [], [eventData]);

  const profiles = useMemo(() => {
    return (allUsers || []).map((candidate) => ({
      id: candidate._id,
      user_id: candidate._id,
      full_name: candidate.name,
      profileImage: candidate.profileImage || "",
      college: candidate.profile?.college || "",
      course: candidate.profile?.course || "",
      year: candidate.profile?.year || "",
      sleep_schedule: candidate.preferences?.sleepSchedule || candidate.profile?.sleep_schedule || null,
      cleanliness: candidate.preferences?.cleanlinessLevel || candidate.profile?.cleanliness || null,
      study_habits: candidate.preferences?.studyHabits || candidate.profile?.study_habits || null,
      smoking_drinking: candidate.preferences?.smokingPreference
        ? `${candidate.preferences.smokingPreference}/${candidate.preferences.drinkingPreference || "Neither"}`
        : candidate.profile?.smoking_drinking || null,
      budgetRange: candidate.preferences?.budgetRange || null,
      preferredLocation: candidate.preferences?.preferredLocation || null,
      guestPolicy: candidate.preferences?.guestPolicy || null,
      petsPreference: candidate.preferences?.petsPreference || null,
    }));
  }, [allUsers]);

  const isInitialLoading = loadingUsers && profiles.length === 0;

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate("/login");
      } else if (!user.profileCompleted) {
        navigate("/profile-setup");
      }
    }
  }, [user, authLoading, navigate]);

  const getConnectionInfo = (candidateId) => getConnectionStatus(connections, candidateId);

  const handleSendConnection = async (targetUserId) => {
    if (!targetUserId || actionLoadingId) return;
    try {
      setActionLoadingId(targetUserId);
      await connectionMutation.mutateAsync({ action: "request", targetUserId });
      toast({
        title: "Connection Request Sent",
        description: "Your roommate connection request was sent successfully.",
      });
    } catch (err) {
      toast({
        title: "Could not send request",
        description: err.message || "Failed to send connection request.",
        variant: "destructive",
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateConnection = async (connectionId, status) => {
    if (!connectionId || actionLoadingId) return;
    try {
      setActionLoadingId(connectionId);
      await connectionMutation.mutateAsync({ action: "update", connectionId, status });
      toast({
        title: status === "accepted" ? "Connection Accepted!" : "Request Declined",
        description: status === "accepted" ? "You are now connected as potential roommates." : "Request removed.",
      });
    } catch (err) {
      toast({
        title: "Update failed",
        description: err.message || "Could not update connection status.",
        variant: "destructive",
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRemoveConnection = async (connectionId) => {
    if (!connectionId || actionLoadingId) return;
    try {
      setActionLoadingId(connectionId);
      await connectionMutation.mutateAsync({ action: "cancel", connectionId });
      toast({ title: "Connection Removed" });
    } catch (err) {
      toast({
        title: "Failed to remove",
        description: err.message || "Could not remove connection.",
        variant: "destructive",
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleToggleSaveProfile = async (targetUserId) => {
    try {
      const isSaved = savedProfileIds.includes(targetUserId);
      toggleSaveMutation.mutate(targetUserId);
      toast({
        title: !isSaved ? "Profile Saved" : "Profile Unsaved",
        description: !isSaved ? "Added to your saved roommate bookmarks." : "Removed from saved bookmarks.",
      });
    } catch (err) {
      toast({
        title: "Bookmark action failed",
        description: err.message,
        variant: "destructive",
      });
    }
  };

  const myProfile = useMemo(() => {
    if (!user) return null;
    return {
      id: user._id,
      user_id: user._id,
      full_name: user.name,
      college: user.profile?.college || "",
      course: user.profile?.course || "",
      year: user.profile?.year || "",
      sleep_schedule: user.preferences?.sleepSchedule || user.profile?.sleep_schedule || null,
      cleanliness: user.preferences?.cleanlinessLevel || user.profile?.cleanliness || null,
      study_habits: user.preferences?.studyHabits || user.profile?.study_habits || null,
      smoking_drinking: user.preferences?.smokingPreference
        ? `${user.preferences.smokingPreference}/${user.preferences.drinkingPreference || "Neither"}`
        : user.profile?.smoking_drinking || null,
      budgetRange: user.preferences?.budgetRange || null,
      preferredLocation: user.preferences?.preferredLocation || null,
      guestPolicy: user.preferences?.guestPolicy || null,
      petsPreference: user.preferences?.petsPreference || null,
    };
  }, [user]);

  const roommateMatches = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return profiles
      .map((profile) => ({
        ...profile,
        match: myProfile ? calcMatch(myProfile, profile) : 50,
        traits: getTraits(profile),
        initials: getInitials(profile.full_name),
      }))
      .filter((profile) => {
        if (!normalizedSearch) return true;
        return (
          profile.full_name.toLowerCase().includes(normalizedSearch) ||
          profile.course.toLowerCase().includes(normalizedSearch) ||
          profile.college.toLowerCase().includes(normalizedSearch)
        );
      })
      .sort((a, b) => b.match - a.match);
  }, [profiles, myProfile, search]);

  const topMatches = roommateMatches.slice(0, 4);
  const recentChatContacts = roommateMatches.slice(0, 6);

  const userCompletion = useMemo(() => {
    if (!user) return 0;
    let score = 0;
    if (user.profileImage) score += 10;
    const basic = [user.name, user.age, user.gender, user.profile?.college, user.profile?.course, user.profile?.year, user.city, user.state];
    score += Math.round((basic.filter(Boolean).length / basic.length) * 25);
    if (user.bio) score += 5;
    if (user.interests?.length) score += 5;
    if (user.hobbies?.length || user.languages?.length) score += 5;
    const prefs = [
      user.preferences?.budgetRange, user.preferences?.preferredLocation, user.preferences?.moveInDate,
      user.preferences?.smokingPreference, user.preferences?.drinkingPreference, user.preferences?.cleanlinessLevel,
      user.preferences?.sleepSchedule, user.preferences?.studyHabits, user.preferences?.guestPolicy, user.preferences?.petsPreference
    ];
    score += Math.round((prefs.filter(Boolean).length / prefs.length) * 30);
    if (user.socialLinks?.linkedin || user.socialLinks?.instagram || user.socialLinks?.portfolio) score += 10;
    if (user.verificationStatus === "verified") score += 10;
    return Math.min(score, 100);
  }, [user]);

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      if (eventFilter === "attending") {
        return event.attendees?.includes(user?._id);
      }
      if (eventFilter === "my-events") {
        return event.organizer?._id === user?._id || event.organizer === user?._id;
      }
      return true;
    });
  }, [events, eventFilter, user?._id]);

  const handleRsvpToggle = async (eventId) => {
    try {
      const updatedEvent = await api.put(`/api/events/${eventId}/rsvp`);
      queryClient.setQueryData(QUERY_KEYS.events, (prev = []) =>
        prev.map((evt) => (evt._id === eventId ? updatedEvent : evt))
      );
      toast({
        title: "RSVP Updated",
        description: `Successfully updated your RSVP for "${updatedEvent.title}".`,
      });
    } catch (err) {
      toast({
        title: "Failed to RSVP",
        description: err.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if (!eventTitle || !eventDescription || !eventDate || !eventLocation) {
      toast({
        title: "Validation Error",
        description: "All fields are required.",
        variant: "destructive",
      });
      return;
    }

    setEventSubmitting(true);
    try {
      const newEvent = await api.post("/api/events", {
        title: eventTitle,
        description: eventDescription,
        date: eventDate,
        location: eventLocation,
      });

      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.events });

      setEventTitle("");
      setEventDescription("");
      setEventDate("");
      setEventLocation("");
      setShowCreateEventModal(false);

      toast({
        title: "Event Created",
        description: `Successfully created "${newEvent.title}".`,
      });
    } catch (err) {
      toast({
        title: "Failed to create event",
        description: err.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setEventSubmitting(false);
    }
  };

  const switchSection = (newSection) => {
    setSection(newSection);
    const url = new URL(window.location);
    url.searchParams.set("tab", newSection);
    window.history.replaceState({}, "", url);
  };

  if (authLoading || isInitialLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <DashboardSkeleton />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {/* ==================================================
            MAIN DESKTOP LAYOUT: Left Sidebar + Right Content
           ================================================== */}
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
          {/* Vertical Dashboard Sidebar (Desktop ~230-240px wide, sticky) */}
          <DashboardSidebar
            activeTab={section}
            onSelectTab={switchSection}
            unreadNotifications={unreadCount}
            pendingConnectionsCount={connections.pendingIncoming?.length || 0}
            className="hidden lg:block lg:sticky lg:top-24"
          />

          {/* Mobile Section Selector Navigation (Collapsed horizontally on small screens) */}
          <div className="lg:hidden w-full bg-white rounded-xl border border-[#DED7CC] p-1.5 shadow-2xs">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {mobileNavItems.map((item) => {
                const active = section === item.key;
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => switchSection(item.key)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? "bg-[#26364A] text-white"
                        : "text-[#74706A] hover:bg-[#F1EAE0] hover:text-[#26364A]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                    {item.key === "notifications" && unreadCount > 0 && (
                      <span className="ml-1 text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-[#C65D3A] text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Dashboard Content Area */}
          <section className="flex-1 min-w-0 w-full space-y-6">
            {/* --------------------------------------------------
                TAB 1: OVERVIEW (Hero, Top Matches, Events, Map)
               -------------------------------------------------- */}
            {section === "overview" && (
              <div className="space-y-6">
                {/* Hero / Welcome & Compact Profile Setup Card */}
                <ProfileCompletionCard
                  userCompletion={userCompletion}
                  userName={user?.name}
                  isProfileCompleted={user?.profileCompleted}
                />

                {/* Real Campus Community Statistics Strip */}
                <div className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-xs">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                    <div className="space-y-0.5">
                      <p className="font-display text-2xl sm:text-3xl font-bold text-[#26364A]">
                        {stats?.verifiedStudents ? stats.verifiedStudents.toLocaleString() : "0"}
                      </p>
                      <p className="text-xs text-[#74706A] font-medium">Verified Students</p>
                    </div>
                    <div className="space-y-0.5 border-l border-[#DED7CC]/60 pl-2">
                      <p className="font-display text-2xl sm:text-3xl font-bold text-[#26364A]">
                        {stats?.activeCampuses ? `${stats.activeCampuses} Active` : "Coming soon"}
                      </p>
                      <p className="text-xs text-[#74706A] font-medium">
                        {stats?.activeCampuses ? "Campuses Represented" : "Partner Campuses"}
                      </p>
                    </div>
                    <div className="space-y-0.5 sm:border-l border-[#DED7CC]/60 sm:pl-2">
                      <p className="font-display text-2xl sm:text-3xl font-bold text-[#26364A]">
                        {stats?.roommateMatches ? stats.roommateMatches.toLocaleString() : "0"}
                      </p>
                      <p className="text-xs text-[#74706A] font-medium">Roommate Matches</p>
                    </div>
                    <div className="space-y-0.5 border-l border-[#DED7CC]/60 pl-2">
                      <p className="font-display text-2xl sm:text-3xl font-bold text-[#26364A]">
                        {stats?.campusClubs ? stats.campusClubs.toLocaleString() : "0"}
                      </p>
                      <p className="text-xs text-[#74706A] font-medium">Campus Clubs</p>
                    </div>
                  </div>
                </div>

                {/* Category-Based Accommodation Actions */}
                <div className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#DED7CC]/60 pb-3">
                    <div>
                      <h3 className="font-display font-bold text-base text-[#26364A] flex items-center gap-2">
                        <Home className="w-4 h-4 text-[#C65D3A]" />
                        Accommodation Actions
                      </h3>
                      <p className="text-xs text-[#74706A] mt-0.5">
                        Tailored housing actions based on your student category
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("/edit-profile")}
                      className="text-xs font-semibold text-[#C65D3A] hover:text-[#A94A2D] self-start sm:self-auto cursor-pointer"
                    >
                      Update Category →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* Category 1: Roommate Seeker */}
                    {(user?.accommodationIntent?.includes("roommate") || (!user?.accommodationIntent?.length)) && (
                      <div className={`p-4 rounded-xl border flex flex-col justify-between transition-colors ${
                        user?.accommodationIntent?.includes("roommate")
                          ? "bg-[#FAF7F2] border-[#DED7CC]"
                          : "bg-white border-dashed border-[#DED7CC]"
                      }`}>
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="font-bold text-sm text-[#26364A] flex items-center gap-1.5">
                              <Users className="w-4 h-4 text-[#C65D3A]" />
                              Roommate Seeker
                            </span>
                            {user?.accommodationIntent?.includes("roommate") && (
                              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#26364A] text-white">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#74706A] leading-relaxed">
                            You have accommodation and need a roommate to share rent and expenses.
                          </p>
                        </div>
                        <div className="mt-4 pt-3 border-t border-[#DED7CC]/60 flex items-center justify-between">
                          <span className="text-[11px] text-[#74706A]">Compatibility Matcher</span>
                          <button
                            type="button"
                            onClick={() => switchSection("roommates")}
                            className="px-3 py-1.5 bg-[#26364A] hover:bg-[#1E2B3A] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
                          >
                            Find Roommates
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Category 2: Room / Hostel Seeker */}
                    {(user?.accommodationIntent?.includes("room") || (!user?.accommodationIntent?.length)) && (
                      <div className={`p-4 rounded-xl border flex flex-col justify-between transition-colors ${
                        user?.accommodationIntent?.includes("room")
                          ? "bg-[#FAF7F2] border-[#DED7CC]"
                          : "bg-white border-dashed border-[#DED7CC]"
                      }`}>
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="font-bold text-sm text-[#26364A] flex items-center gap-1.5">
                              <Home className="w-4 h-4 text-[#C65D3A]" />
                              Room / Hostel Seeker
                            </span>
                            {user?.accommodationIntent?.includes("room") && (
                              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#C65D3A] text-white">
                                Selected
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#74706A] leading-relaxed">
                            You need accommodation, such as a rented room, flat, PG, or hostel.
                          </p>
                        </div>
                        <div className="mt-4 pt-3 border-t border-[#DED7CC]/60 flex items-center justify-between">
                          <span className="text-[11px] text-[#C65D3A] font-medium">Listings coming soon</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setShowMapModal(true)}
                              className="px-2.5 py-1.5 bg-[#FAF7F2] hover:bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                            >
                              Campus Map
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate("/communities")}
                              className="px-3 py-1.5 bg-[#C65D3A] hover:bg-[#A94A2D] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors cursor-pointer"
                            >
                              Housing Groups
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Dashboard Responsive Grid: Matches (Col 2) + Events (Col 1) */}
                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
                  {/* Left Column (2 Cols on desktop): Top Matches + Map */}
                  <div className="xl:col-span-2 space-y-6">
                    {/* Top Matches Header */}
                    <div className="flex items-end justify-between">
                      <div>
                        <h2 className="font-display text-xl sm:text-2xl font-bold text-[#26364A]">
                          Top Matches
                        </h2>
                        <p className="text-xs sm:text-sm text-[#74706A] mt-0.5">
                          Based on your preferences and university
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchSection("roommates")}
                        className="text-xs sm:text-sm font-semibold text-[#C65D3A] hover:text-[#A94A2D] inline-flex items-center gap-1 transition-colors group cursor-pointer"
                      >
                        <span>View all</span>
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    </div>

                    {/* Top Matches Cards Grid */}
                    {topMatches.length === 0 ? (
                      <EmptyState
                        icon={Users}
                        title="No matching roommates found yet"
                        description="Complete your living preferences and study habits to discover compatible roommates."
                        actionLabel="Update Preferences"
                        onAction={() => navigate("/profile-setup")}
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        {topMatches.slice(0, 4).map((match) => (
                          <MatchCard
                            key={match.id}
                            match={match}
                            isSaved={savedProfileIds.includes(match.user_id)}
                            onToggleSave={handleToggleSaveProfile}
                          />
                        ))}
                      </div>
                    )}

                    {/* Interactive Campus Map Preview Card */}
                    <div
                      onClick={() => setShowMapModal(true)}
                      className="relative w-full h-44 sm:h-48 rounded-2xl overflow-hidden border border-[#DED7CC] shadow-xs group cursor-pointer"
                    >
                      <div
                        className="w-full h-full bg-cover bg-center transition-transform duration-700 group-hover:scale-105"
                        style={{
                          backgroundImage: `url('https://lh3.googleusercontent.com/aida-public/AB6AXuD6StIsGkTb0_UdiMTNjOOXyDDJHWKeH621u96w_l-D3pAcTsGj8nG-8AfGlhbJCQtxCP4CimLx_McgWc2p0-VQ5JxnbyI7_Rg43T0H7iJxKBVUN5jkng6zpJJWHV32n2kOIcnR-m1XLz2DTOFirZk4XJE4Xyj-n2qisYl2qCml9zrmGa6K05j-AJxCEUGH6ArwuixjsobId8_5drXmrSUQVer0s1mHW0A2PMFfIpOjTZb4-_6vAr9FIg')`,
                        }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#26364A]/90 via-[#26364A]/30 to-transparent flex items-end p-5 sm:p-6">
                        <div className="flex items-center justify-between w-full text-white">
                          <div>
                            <h3 className="font-display font-bold text-base sm:text-lg">
                              Explore Campus Housing Map
                            </h3>
                            <p className="text-xs text-white/80 mt-0.5">
                              Find student residences and apartments near your classrooms
                            </p>
                          </div>
                          <button
                            type="button"
                            className="px-3.5 py-2 bg-[#C65D3A] hover:bg-[#A94A2D] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors shrink-0 ml-3"
                          >
                            Open Map
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column (1 Col on desktop): Campus Events */}
                  <div className="space-y-4">
                    <div className="bg-white rounded-2xl border border-[#DED7CC] p-5 shadow-xs flex flex-col">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="font-display text-lg font-bold text-[#26364A]">
                            Campus Events
                          </h3>
                          <p className="text-xs text-[#74706A]">Upcoming college activities</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowCreateEventModal(true)}
                            className="p-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F1EAE0] border border-[#DED7CC] text-[#26364A] transition-colors"
                            title="Create Event"
                            aria-label="Create Event"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => switchSection("events")}
                            className="text-xs font-semibold text-[#C65D3A] hover:text-[#A94A2D] p-1 transition-colors"
                          >
                            View all →
                          </button>
                        </div>
                      </div>

                      {/* Filter Pills */}
                      <div className="flex gap-1.5 p-1 bg-[#FAF7F2] rounded-xl mb-4 border border-[#DED7CC]/60">
                        {["all", "attending", "my-events"].map((filterKey) => (
                          <button
                            key={filterKey}
                            type="button"
                            onClick={() => setEventFilter(filterKey)}
                            className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all ${
                              eventFilter === filterKey
                                ? "bg-white text-[#26364A] shadow-2xs"
                                : "text-[#74706A] hover:text-[#26364A]"
                            }`}
                          >
                            {filterKey === "all" ? "All" : filterKey === "attending" ? "RSVPs" : "Mine"}
                          </button>
                        ))}
                      </div>

                      {/* Events List */}
                      <div className="space-y-3">
                        {filteredEvents.length === 0 ? (
                          <div className="text-center py-8 text-xs text-[#74706A] bg-[#FAF7F2] rounded-xl border border-dashed border-[#DED7CC] p-4">
                            <p className="font-medium text-[#26364A]">Nothing scheduled yet</p>
                            <p className="mt-1">Explore campus events and find something interesting.</p>
                            <button
                              type="button"
                              onClick={() => setEventFilter("all")}
                              className="mt-3 text-xs font-semibold text-[#C65D3A] hover:underline"
                            >
                              Explore Events
                            </button>
                          </div>
                        ) : (
                          filteredEvents.slice(0, 3).map((event) => (
                            <EventCard
                              key={event._id}
                              event={event}
                              currentUserId={user?._id}
                              onRsvpToggle={handleRsvpToggle}
                              compact
                            />
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* --------------------------------------------------
                TAB 2: ROOMMATES
               -------------------------------------------------- */}
            {section === "roommates" && (
              <div className="space-y-6">
                <PageHeader
                  title="Roommate Search"
                  subtitle="Search by student name or college major to find your ideal roommate match."
                />

                <div className="relative max-w-xl">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                  <Input
                    placeholder="Search roommates by name, major, or college..."
                    className="pl-10 h-10 rounded-xl bg-white border-[#DED7CC]"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                {roommateMatches.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="No matching roommates found"
                    description="Try adjusting your search query or explore other college programs."
                  />
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {roommateMatches.map((match) => {
                      const conn = getConnectionInfo(match.user_id);
                      const isLoading = Boolean(
                        actionLoadingId &&
                        (actionLoadingId === match.user_id || (conn.connectionId && actionLoadingId === conn.connectionId))
                      );

                      const renderAction = () => {
                        if (conn.status === "accepted") {
                          return (
                            <div className="flex gap-2 w-full">
                              <span className="flex-1 py-1.5 px-2 bg-emerald-50 text-emerald-700 border border-emerald-200/60 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1">
                                <UserCheck className="w-3.5 h-3.5" /> Connected
                              </span>
                              <Button
                                variant="hero"
                                size="sm"
                                className="flex-1 text-xs"
                                onClick={() => navigate(`/chat?to=${match.user_id}`)}
                              >
                                <MessageCircle className="w-3.5 h-3.5 mr-1" /> Chat
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-xs"
                                onClick={() => navigate(`/profile?id=${match.user_id}`)}
                              >
                                View
                              </Button>
                            </div>
                          );
                        }

                        if (conn.status === "pending_sent") {
                          return (
                            <div className="flex gap-2 w-full">
                              <Button
                                variant="outline"
                                size="sm"
                                className="flex-1 min-w-0 bg-amber-50 text-amber-700 border-amber-200 text-xs"
                                onClick={() => handleRemoveConnection(conn.connectionId)}
                                disabled={isLoading}
                              >
                                {isLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin shrink-0" />
                                ) : (
                                  <Clock className="w-3.5 h-3.5 mr-1 shrink-0" />
                                )}
                                <span className="truncate">Requested (Cancel)</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-xs shrink-0"
                                onClick={() => navigate(`/profile?id=${match.user_id}`)}
                              >
                                View
                              </Button>
                            </div>
                          );
                        }

                        if (conn.status === "pending_received") {
                          return (
                            <div className="flex gap-1.5 w-full">
                              <Button
                                variant="hero"
                                size="sm"
                                className="flex-1 min-w-0 text-xs"
                                onClick={() => handleUpdateConnection(conn.connectionId, "accepted")}
                                disabled={isLoading}
                              >
                                {isLoading ? (
                                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin shrink-0" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 mr-1 shrink-0" />
                                )}
                                <span className="truncate">Accept</span>
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-xs shrink-0"
                                onClick={() => handleUpdateConnection(conn.connectionId, "rejected")}
                                disabled={isLoading}
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-xs shrink-0"
                                onClick={() => navigate(`/profile?id=${match.user_id}`)}
                              >
                                View
                              </Button>
                            </div>
                          );
                        }

                        return (
                          <div className="flex gap-2 w-full">
                            <Button
                              variant="hero"
                              size="sm"
                              className="flex-1 min-w-0 text-xs"
                              onClick={() => handleSendConnection(match.user_id)}
                              disabled={isLoading}
                            >
                              {isLoading ? (
                                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin shrink-0" />
                              ) : (
                                <UserPlus className="w-3.5 h-3.5 mr-1 shrink-0" />
                              )}
                              <span className="truncate">Connect</span>
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-xs shrink-0"
                              onClick={() => navigate(`/profile?id=${match.user_id}`)}
                            >
                              View Profile
                            </Button>
                          </div>
                        );
                      };

                      return (
                        <MatchCard
                          key={match.id}
                          match={match}
                          isSaved={savedProfileIds.includes(match.user_id)}
                          onToggleSave={handleToggleSaveProfile}
                          customAction={renderAction()}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* --------------------------------------------------
                TAB 3: CONNECTIONS
               -------------------------------------------------- */}
            {section === "connections" && (
              <div className="space-y-6">
                <PageHeader
                  title="Roommate Connections"
                  subtitle="Manage your roommate network, pending requests, and saved candidates."
                />

                <div className="flex flex-wrap gap-2 border-b border-[#DED7CC] pb-4">
                  {[
                    { key: "all", label: `Connected (${connections.accepted?.length || 0})` },
                    { key: "requests", label: `Received Requests (${connections.pendingIncoming?.length || 0})` },
                    { key: "sent", label: `Sent Requests (${connections.pendingOutgoing?.length || 0})` },
                    { key: "saved", label: `Bookmarked (${savedProfileIds.length})` },
                  ].map((tab) => (
                    <Button
                      key={tab.key}
                      variant={activeConnectionTab === tab.key ? "default" : "outline"}
                      size="sm"
                      onClick={() => setActiveConnectionTab(tab.key)}
                      className="rounded-lg text-xs"
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>

                {/* Connected Tab */}
                {activeConnectionTab === "all" && (
                  <div>
                    {!connections.accepted || connections.accepted.length === 0 ? (
                      <EmptyState
                        icon={Users}
                        title="You're not connected with anyone yet"
                        description="Browse matching roommates from your college and send them a connection request to team up."
                        actionLabel="Find Roommates"
                        onAction={() => switchSection("roommates")}
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {connections.accepted.map((conn) => {
                          const peer = conn.requester?._id === user?._id ? conn.recipient : conn.requester;
                          if (!peer) return null;
                          return (
                            <div
                              key={conn._id}
                              className="bg-white rounded-2xl p-5 border border-[#DED7CC] shadow-xs flex flex-col justify-between"
                            >
                              <div>
                                <div className="flex items-center gap-3.5 mb-3.5">
                                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#FAF7F2] border border-[#DED7CC] shrink-0">
                                    <img
                                      src={peer.profileImage || `https://api.dicebear.com/7.x/initials/svg?seed=${peer.name}`}
                                      alt={peer.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="font-display font-semibold text-sm sm:text-base text-[#26364A] truncate">{peer.name}</h4>
                                    <p className="text-xs text-[#C65D3A] font-medium truncate">{peer.profile?.course || "Student"}</p>
                                    <p className="text-xs text-[#74706A] truncate">{peer.profile?.college || ""}</p>
                                  </div>
                                </div>
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                                  <UserCheck className="w-3.5 h-3.5" /> Connected
                                </div>
                              </div>
                              <div className="flex gap-2 mt-5 pt-3.5 border-t border-[#DED7CC]/60">
                                <Button
                                  variant="hero"
                                  size="sm"
                                  className="flex-1 text-xs"
                                  onClick={() => navigate(`/chat?to=${peer._id}`)}
                                >
                                  <MessageCircle className="w-3.5 h-3.5 mr-1" /> Message
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-xs"
                                  onClick={() => navigate(`/profile?id=${peer._id}`)}
                                >
                                  Profile
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-[#B94A48] hover:bg-[#B94A48]/10 text-xs px-2"
                                  onClick={() => handleRemoveConnection(conn._id)}
                                  disabled={actionLoadingId === conn._id}
                                >
                                  Remove
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Received Requests Tab */}
                {activeConnectionTab === "requests" && (
                  <div>
                    {!connections.pendingIncoming || connections.pendingIncoming.length === 0 ? (
                      <EmptyState
                        icon={Clock}
                        title="No pending connection requests"
                        description="When students send you a roommate request, they will appear here."
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {connections.pendingIncoming.map((conn) => {
                          const requester = conn.requester;
                          if (!requester) return null;
                          return (
                            <div
                              key={conn._id}
                              className="bg-white rounded-2xl p-5 border border-[#DED7CC] shadow-xs flex flex-col justify-between"
                            >
                              <div>
                                <div className="flex items-center gap-3.5 mb-3">
                                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#FAF7F2] border border-[#DED7CC] shrink-0">
                                    <img
                                      src={requester.profileImage || `https://api.dicebear.com/7.x/initials/svg?seed=${requester.name}`}
                                      alt={requester.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="font-display font-semibold text-sm sm:text-base text-[#26364A] truncate">{requester.name}</h4>
                                    <p className="text-xs text-[#C65D3A] font-medium truncate">{requester.profile?.course || "Student"}</p>
                                    <p className="text-xs text-[#74706A] truncate">{requester.profile?.college || ""}</p>
                                  </div>
                                </div>
                                {conn.message && (
                                  <p className="text-xs bg-[#FAF7F2] p-2.5 rounded-lg text-[#74706A] mb-3 border border-[#DED7CC]/60 italic">
                                    "{conn.message}"
                                  </p>
                                )}
                              </div>
                              <div className="flex gap-2 mt-4 pt-3.5 border-t border-[#DED7CC]/60">
                                <Button
                                  variant="hero"
                                  size="sm"
                                  className="flex-1 text-xs"
                                  onClick={() => handleUpdateConnection(conn._id, "accepted")}
                                  disabled={actionLoadingId === conn._id}
                                >
                                  <Check className="w-3.5 h-3.5 mr-1" /> Accept
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="flex-1 text-xs"
                                  onClick={() => handleUpdateConnection(conn._id, "rejected")}
                                  disabled={actionLoadingId === conn._id}
                                >
                                  <X className="w-3.5 h-3.5 mr-1" /> Decline
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-xs"
                                  onClick={() => navigate(`/profile?id=${requester._id}`)}
                                >
                                  Profile
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Sent Requests Tab */}
                {activeConnectionTab === "sent" && (
                  <div>
                    {!connections.pendingOutgoing || connections.pendingOutgoing.length === 0 ? (
                      <EmptyState
                        icon={Clock}
                        title="No outgoing requests sent"
                        description="Requests you send to potential roommates will be listed here."
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {connections.pendingOutgoing.map((conn) => {
                          const recipient = conn.recipient;
                          if (!recipient) return null;
                          return (
                            <div
                              key={conn._id}
                              className="bg-white rounded-2xl p-5 border border-[#DED7CC] shadow-xs flex flex-col justify-between"
                            >
                              <div>
                                <div className="flex items-center gap-3.5 mb-3">
                                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#FAF7F2] border border-[#DED7CC] shrink-0">
                                    <img
                                      src={recipient.profileImage || `https://api.dicebear.com/7.x/initials/svg?seed=${recipient.name}`}
                                      alt={recipient.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="font-display font-semibold text-sm sm:text-base text-[#26364A] truncate">{recipient.name}</h4>
                                    <p className="text-xs text-[#C65D3A] font-medium truncate">{recipient.profile?.course || "Student"}</p>
                                    <p className="text-xs text-[#74706A] truncate">{recipient.profile?.college || ""}</p>
                                  </div>
                                </div>
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                                  <Clock className="w-3.5 h-3.5" /> Request Pending
                                </span>
                              </div>
                              <div className="flex gap-2 mt-5 pt-3.5 border-t border-[#DED7CC]/60">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="flex-1 text-xs"
                                  onClick={() => handleRemoveConnection(conn._id)}
                                  disabled={actionLoadingId === conn._id}
                                >
                                  Cancel Request
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-xs"
                                  onClick={() => navigate(`/profile?id=${recipient._id}`)}
                                >
                                  Profile
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Bookmarked / Saved Tab */}
                {activeConnectionTab === "saved" && (
                  <div>
                    {savedProfileIds.length === 0 ? (
                      <EmptyState
                        icon={Bookmark}
                        title="No bookmarked profiles"
                        description="Save candidates from the roommate search to review their habits and compatibility later."
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {roommateMatches
                          .filter((m) => savedProfileIds.includes(m.user_id))
                          .map((match) => (
                            <MatchCard
                              key={match.id}
                              match={match}
                              isSaved={true}
                              onToggleSave={handleToggleSaveProfile}
                            />
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* --------------------------------------------------
                TAB 4: EVENTS
               -------------------------------------------------- */}
            {section === "events" && (
              <div className="space-y-6">
                <PageHeader
                  title="Campus Events"
                  subtitle="Discover campus meetups, study sessions, and activities hosted by students."
                  action={
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={() => setShowCreateEventModal(true)}
                      className="rounded-xl text-xs"
                    >
                      <Plus className="w-4 h-4 mr-1" /> Create Event
                    </Button>
                  }
                />

                <div className="flex gap-2 border-b border-[#DED7CC] pb-4">
                  {[
                    { key: "all", label: "All Events" },
                    { key: "attending", label: `My RSVPs (${events.filter((e) => e.attendees?.includes(user?._id)).length})` },
                    { key: "my-events", label: `Hosted by Me (${events.filter((e) => (e.organizer?._id || e.organizer) === user?._id).length})` },
                  ].map((filterTab) => (
                    <Button
                      key={filterTab.key}
                      variant={eventFilter === filterTab.key ? "default" : "outline"}
                      size="sm"
                      onClick={() => setEventFilter(filterTab.key)}
                      className="rounded-lg text-xs"
                    >
                      {filterTab.label}
                    </Button>
                  ))}
                </div>

                {filteredEvents.length === 0 ? (
                  <EmptyState
                    icon={Calendar}
                    title="No campus events found"
                    description="Be the first to create an event for your college community."
                    actionLabel="Create Event"
                    onAction={() => setShowCreateEventModal(true)}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {filteredEvents.map((event) => (
                      <EventCard
                        key={event._id}
                        event={event}
                        currentUserId={user?._id}
                        onRsvpToggle={handleRsvpToggle}
                      />
                    ))}
                  </div>
                )}

                {/* Live events from Unstop, Devpost and Codeforces (same as the mobile app) */}
                <LiveEventsSection />
              </div>
            )}

            {/* --------------------------------------------------
                TAB 5: CHATS
               -------------------------------------------------- */}
            {section === "chats" && (
              <div className="space-y-6">
                <PageHeader
                  title="Direct Chats"
                  subtitle="Recent contacts and fast access to conversations with peers."
                />

                <div className="relative max-w-xl">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                  <Input
                    placeholder="Search chat contacts by name..."
                    className="pl-10 h-10 rounded-xl bg-white border-[#DED7CC]"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                <div className="space-y-2.5 max-w-2xl">
                  {recentChatContacts.length === 0 ? (
                    <EmptyState
                      icon={MessageCircle}
                      title="No chat conversations yet"
                      description="Connect with students or roommates to initiate messaging."
                    />
                  ) : (
                    recentChatContacts.map((contact) => (
                      <button
                        key={contact.id}
                        type="button"
                        onClick={() => navigate(`/chat?to=${contact.user_id}`)}
                        className="w-full flex items-center gap-3.5 p-3.5 rounded-xl bg-white hover:bg-[#FAF7F2] border border-[#DED7CC] shadow-xs transition-all text-left group"
                      >
                        <div className="w-11 h-11 rounded-full bg-[#26364A] text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                          {contact.initials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <h4 className="font-display font-semibold text-sm text-[#26364A] group-hover:text-[#C65D3A] transition-colors">
                              {contact.full_name}
                            </h4>
                            <span className="text-[11px] text-[#74706A] font-medium">Open →</span>
                          </div>
                          <p className="text-xs text-[#74706A] truncate mt-0.5">
                            {contact.course || contact.college || "Tap to start conversation"}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* --------------------------------------------------
                TAB 6: NOTIFICATIONS
               -------------------------------------------------- */}
            {section === "notifications" && (
              <div className="space-y-6">
                <PageHeader
                  title="Notifications"
                  subtitle="Recent updates on requests, messages, and campus activities."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          await markAllUiNotificationsRead(user?.uid || user?._id, notifications);
                          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications });
                        } catch (err) {
                          console.error("Failed to mark notifications read:", err);
                        }
                      }}
                      className="rounded-lg text-xs"
                    >
                      Mark all read
                    </Button>
                  }
                />

                <div className="space-y-2.5 max-w-2xl">
                  {notifications.length === 0 ? (
                    <EmptyState
                      icon={Bell}
                      title="No notifications yet"
                      description="You're all caught up! New alerts and requests will appear here."
                    />
                  ) : (
                    notifications.map((item) => (
                      <button
                        key={item._id}
                        type="button"
                        className={`w-full text-left rounded-xl border p-4 transition-colors ${
                          item.isRead
                            ? "bg-white border-[#DED7CC] hover:bg-[#FAF7F2]"
                            : "bg-[#C65D3A]/5 border-[#C65D3A]/30 hover:bg-[#C65D3A]/10"
                        }`}
                        onClick={async () => {
                          if (!item.isRead) {
                            try {
                              await markUiNotificationRead(user?.uid || user?._id, item._id);
                              queryClient.invalidateQueries({ queryKey: QUERY_KEYS.notifications });
                            } catch (err) {
                              console.error("Failed to mark notification read:", err);
                            }
                          }
                          if (item.link) navigate(item.link);
                        }}
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                              item.isRead ? "bg-[#DED7CC]" : "bg-[#C65D3A]"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-sm text-[#26364A]">{item.title}</p>
                            <p className="text-xs text-[#74706A] mt-0.5 leading-relaxed">{item.body}</p>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* --------------------------------------------------
                TAB 7: PROFILE
               -------------------------------------------------- */}
            {section === "profile" && myProfile && (
              <div className="space-y-6">
                <PageHeader
                  title="Profile Overview"
                  subtitle="Quick summary of your college details, preferences, and account status."
                />

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                  {/* Left Snapshot Card */}
                  <div className="xl:col-span-1 rounded-2xl bg-white p-6 border border-[#DED7CC] shadow-xs text-center flex flex-col justify-between">
                    <div>
                      <div className="w-20 h-20 rounded-full bg-[#26364A] text-white flex items-center justify-center text-2xl font-bold mx-auto mb-4 shadow-xs">
                        {getInitials(myProfile.full_name)}
                      </div>
                      <h3 className="font-display text-xl font-bold text-[#26364A]">{myProfile.full_name}</h3>
                      <p className="text-xs text-[#74706A] mt-1">
                        {[myProfile.course, myProfile.year, myProfile.college].filter(Boolean).join(" • ") || "Preferences not set"}
                      </p>

                      <div className="mt-5 p-3.5 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] text-left">
                        <div className="flex items-center justify-between text-xs font-semibold mb-1">
                          <span className="text-[#74706A]">Profile Setup</span>
                          <span className="text-[#C65D3A] font-bold">{user?.profileCompleted ? "Complete (100%)" : `${userCompletion}%`}</span>
                        </div>
                        <p className="text-xs text-[#74706A]">
                          {user?.profileCompleted
                            ? "Your profile is complete and visible to matching students."
                            : "Finish your profile setup to unlock higher roommate accuracy."}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 mt-6 pt-5 border-t border-[#DED7CC]">
                      <Button variant="hero" size="sm" onClick={() => navigate("/profile")}>
                        View Public Profile
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate("/edit-profile")}>
                        Edit Profile Details
                      </Button>
                    </div>
                  </div>

                  {/* Right Preferences Card */}
                  <div className="xl:col-span-2 rounded-2xl bg-white p-6 border border-[#DED7CC] shadow-xs">
                    <h3 className="font-display text-lg font-bold text-[#26364A] mb-4">
                      My Living & Roommate Preferences
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        { label: "Sleep Schedule", value: myProfile.sleep_schedule },
                        { label: "Cleanliness", value: myProfile.cleanliness },
                        { label: "Study Habits", value: myProfile.study_habits },
                        { label: "Social / Smoking", value: myProfile.smoking_drinking },
                        { label: "Budget Range", value: myProfile.budgetRange },
                        { label: "Preferred Location", value: myProfile.preferredLocation },
                        { label: "Guest Policy", value: myProfile.guestPolicy },
                        { label: "Pets Preference", value: myProfile.petsPreference },
                      ].map((item) => (
                        <div key={item.label} className="rounded-xl bg-[#FAF7F2] border border-[#DED7CC]/70 p-3.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-[#74706A]">{item.label}</p>
                          <p className="font-semibold text-xs sm:text-sm text-[#26364A] mt-1">{item.value || "Not set"}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-6 pt-5 border-t border-[#DED7CC] flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => navigate("/account-settings")}>
                        Account Settings
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate("/privacy-settings")}>
                        Privacy Settings
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => navigate("/chat")}>
                        Open Direct Chat
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Create Event Dialog Modal */}
        <Dialog open={showCreateEventModal} onOpenChange={setShowCreateEventModal}>
          <DialogContent className="sm:max-w-[480px] rounded-2xl p-6 bg-white border border-[#DED7CC]">
            <DialogHeader>
              <DialogTitle className="font-display font-bold text-xl text-[#26364A]">Create Campus Event</DialogTitle>
              <DialogDescription className="text-xs text-[#74706A]">
                Fill in the details below to host a new meetup or activity for your college.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateEvent} className="space-y-4 pt-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#26364A]">
                  Event Title
                </label>
                <Input
                  required
                  placeholder="e.g. Hackathon Prep Session"
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  className="rounded-xl bg-white border-[#DED7CC]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#26364A]">
                  Description
                </label>
                <textarea
                  required
                  rows={3}
                  className="flex min-h-[80px] w-full rounded-xl border border-[#DED7CC] bg-white px-3 py-2 text-xs sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65D3A] focus-visible:ring-offset-2"
                  placeholder="What is this event about?"
                  value={eventDescription}
                  onChange={(e) => setEventDescription(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#26364A]">
                    Date & Time
                  </label>
                  <Input
                    required
                    type="datetime-local"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="rounded-xl bg-white border-[#DED7CC] text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#26364A]">
                    Location
                  </label>
                  <Input
                    required
                    placeholder="e.g. Student Union, Rm 204"
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    className="rounded-xl bg-white border-[#DED7CC] text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-[#DED7CC]">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowCreateEventModal(false)}
                  disabled={eventSubmitting}
                  className="rounded-lg text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="hero"
                  size="sm"
                  className="rounded-lg text-xs"
                  disabled={eventSubmitting}
                >
                  {eventSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    "Create Event"
                  )}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Interactive Campus Map & Student Verification Modals */}
        <CampusMapModal isOpen={showMapModal} onClose={() => setShowMapModal(false)} />
        <StudentVerificationModal isOpen={showVerifyModal} onClose={() => setShowVerifyModal(false)} />
      </div>
    </div>
  );
};

export default Dashboard;
