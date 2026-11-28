import { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import {
  getConnectionStatusForUI,
  sendConnectionRequest,
  acceptConnectionRequest,
  rejectConnectionRequest,
  cancelConnection,
} from "@/services/firestore/connections";
import { useSavedProfilesQuery, useToggleSaveMutation, QUERY_KEYS } from "@/hooks/useAppData";
import { useQueryClient } from "@tanstack/react-query";
import {
  Loader2,
  Bookmark,
  BookmarkCheck,
  UserCheck,
  UserPlus,
  Clock,
  Check,
  X,
  ShieldCheck,
  GraduationCap,
  MessageCircle,
  Edit3,
  Settings,
  Lock,
  ArrowLeft,
  Sparkles,
  Camera,
  Home,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/useToast";
import { StudentVerificationModal } from "@/components/StudentVerificationModal";

const calculateCompletion = (u) => {
  if (!u) return 0;
  let score = 0;
  if (u.profileImage) score += 10;
  const basic = [u.name, u.age, u.gender, u.profile?.college, u.profile?.course, u.profile?.year, u.city, u.state];
  score += Math.round((basic.filter(Boolean).length / basic.length) * 25);
  if (u.bio) score += 5;
  if (u.interests?.length) score += 5;
  if (u.hobbies?.length || u.languages?.length) score += 5;
  const prefs = [
    u.preferences?.budgetRange, u.preferences?.preferredLocation, u.preferences?.moveInDate,
    u.preferences?.smokingPreference, u.preferences?.drinkingPreference, u.preferences?.cleanlinessLevel,
    u.preferences?.sleepSchedule, u.preferences?.studyHabits, u.preferences?.guestPolicy, u.preferences?.petsPreference
  ];
  score += Math.round((prefs.filter(Boolean).length / prefs.length) * 30);
  if (u.socialLinks?.linkedin || u.socialLinks?.instagram || u.socialLinks?.portfolio) score += 10;
  if (u.verificationStatus === "verified") score += 10;
  return Math.min(score, 100);
};

const compressImageFile = (file, { maxWidth, maxHeight, quality }) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
};

const Profile = () => {
  const navigate = useNavigate();
  const { user: currentUser, updateUser } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const viewId = searchParams.get("id");

  const isOwnProfile = !viewId || viewId === currentUser?._id;
  const [profileUser, setProfileUser] = useState(() => (isOwnProfile ? currentUser : null));
  const [loading, setLoading] = useState(() => (isOwnProfile ? !currentUser : true));
  const [completion, setCompletion] = useState(() => (isOwnProfile && currentUser ? calculateCompletion(currentUser) : 0));
  const [showVerifyModal, setShowVerifyModal] = useState(false);

  const [connectionStatus, setConnectionStatus] = useState({ status: "none", connectionId: null });
  const [connLoading, setConnLoading] = useState(false);

  const { data: savedProfiles = [] } = useSavedProfilesQuery();
  const toggleSave = useToggleSaveMutation();

  const isSaved = useMemo(() => {
    if (isOwnProfile || !viewId) return false;
    return savedProfiles.some((p) => (p._id || p) === viewId);
  }, [savedProfiles, isOwnProfile, viewId]);

  const coverFileRef = useRef(null);
  const avatarFileRef = useRef(null);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const profileLoadedRef = useRef(false);
  const lastViewIdRef = useRef(viewId);

  // Sync if currentUser updates and it's own profile
  useEffect(() => {
    if (isOwnProfile && currentUser) {
      if (!profileUser || profileUser._id !== currentUser._id) {
        setProfileUser(currentUser);
        setCompletion(calculateCompletion(currentUser));
        setLoading(false);
      }
    }
  }, [isOwnProfile, currentUser, profileUser]);

  useEffect(() => {
    if (lastViewIdRef.current !== viewId) {
      profileLoadedRef.current = false;
      lastViewIdRef.current = viewId;
    }

    if (profileLoadedRef.current) return;
    profileLoadedRef.current = true;

    const fetchProfile = async () => {
      if (!profileUser) {
        setLoading(true);
      }
      try {
        if (isOwnProfile) {
          const res = await api.get("/api/profile");
          setProfileUser(res.user);
          setCompletion(res.completionPercentage);
          updateUser(res.user);
        } else {
          const [userRes, connData] = await Promise.all([
            api.get(`/api/users/${viewId}`),
            getConnectionStatusForUI(currentUser?.uid || currentUser?._id, viewId).catch(() => ({ status: "none", connectionId: null })),
          ]);
          setProfileUser(userRes);
          setConnectionStatus(connData || { status: "none", connectionId: null });
          setCompletion(calculateCompletion(userRes));
        }
      } catch (err) {
        console.error("Failed to load profile:", err);
        toast({
          title: "Error loading profile",
          description: err.message || "Failed to fetch student profile",
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };

    if (currentUser) {
      fetchProfile();
    }
  }, [viewId, currentUser, isOwnProfile, toast, updateUser, profileUser]);

  const handleSendConnection = async () => {
    if (!viewId || connLoading) return;
    const prevStatus = connectionStatus;
    try {
      setConnLoading(true);
      setConnectionStatus({ status: "pending_sent", connectionId: null });
      const res = await sendConnectionRequest(currentUser?.uid || currentUser?._id, viewId);
      setConnectionStatus({ status: res.status === "accepted" ? "accepted" : "pending_sent", connectionId: res.id });
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
      toast({ title: "Connection Request Sent", description: "Request is now pending." });
    } catch (err) {
      setConnectionStatus(prevStatus);
      toast({ title: "Failed to send request", description: err.message, variant: "destructive" });
    } finally {
      setConnLoading(false);
    }
  };

  const handleUpdateConnection = async (status) => {
    if (!connectionStatus?.connectionId || connLoading) return;
    const prevStatus = connectionStatus;
    try {
      setConnLoading(true);
      setConnectionStatus((prev) => ({ ...prev, status }));
      await (status === "accepted"
        ? acceptConnectionRequest(connectionStatus.connectionId, currentUser?.uid || currentUser?._id)
        : rejectConnectionRequest(connectionStatus.connectionId, currentUser?.uid || currentUser?._id));
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
      toast({
        title: status === "accepted" ? "Connection Accepted!" : "Connection Declined",
      });
    } catch (err) {
      setConnectionStatus(prevStatus);
      toast({ title: "Failed to update", description: err.message, variant: "destructive" });
    } finally {
      setConnLoading(false);
    }
  };

  const handleCancelConnection = async () => {
    if (!connectionStatus?.connectionId || connLoading) return;
    const prevStatus = connectionStatus;
    try {
      setConnLoading(true);
      setConnectionStatus({ status: "none", connectionId: null });
      await cancelConnection(connectionStatus.connectionId);
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.connections });
      toast({ title: "Request Cancelled" });
    } catch (err) {
      setConnectionStatus(prevStatus);
      toast({ title: "Failed to cancel", description: err.message, variant: "destructive" });
    } finally {
      setConnLoading(false);
    }
  };

  const handleToggleBookmark = () => {
    if (!viewId) return;
    toggleSave.mutate(viewId, {
      onSuccess: (res) => {
        toast({
          title: res.saved ? "Profile Saved" : "Bookmark Removed",
          description: res.saved ? "Added to your saved bookmarks." : "Removed from bookmarks.",
        });
      },
      onError: (err) => {
        toast({ title: "Failed to bookmark", description: err.message, variant: "destructive" });
      },
    });
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file",
        description: "Please select an image file (JPG, PNG, WebP).",
        variant: "destructive",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Image size must be under 10MB.",
        variant: "destructive",
      });
      return;
    }

    setBannerUploading(true);
    try {
      const imageUrl = await compressImageFile(file, {
        maxWidth: 1600,
        maxHeight: 900,
        quality: 0.8,
      });

      const res = await api.post("/api/profile/image", {
        type: "cover",
        imageUrl,
      });

      setProfileUser((prev) => ({ ...prev, coverImage: res.user.coverImage }));
      updateUser(res.user);
      toast({
        title: "Banner updated",
        description: "Your profile banner has been updated successfully.",
      });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err.message || "Could not update cover banner.",
        variant: "destructive",
      });
    } finally {
      setBannerUploading(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({
        title: "Invalid file",
        description: "Please select an image file.",
        variant: "destructive",
      });
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      toast({
        title: "File too large",
        description: "Image size must be under 10MB.",
        variant: "destructive",
      });
      return;
    }

    setAvatarUploading(true);
    try {
      const imageUrl = await compressImageFile(file, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.82,
      });

      const res = await api.post("/api/profile/image", {
        type: "profile",
        imageUrl,
      });

      setProfileUser((prev) => ({ ...prev, profileImage: res.user.profileImage }));
      updateUser(res.user);
      toast({
        title: "Photo updated",
        description: "Your profile photo has been updated successfully.",
      });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err.message || "Could not update profile photo.",
        variant: "destructive",
      });
    } finally {
      setAvatarUploading(false);
      if (e.target) e.target.value = "";
    }
  };

  if (loading && !profileUser) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] pb-16 animate-pulse">
        <div className="h-64 sm:h-72 lg:h-80 w-full bg-[#E5DFD5]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-20 sm:-mt-24 relative z-10 space-y-8">
          <div className="bg-white rounded-3xl border border-[#DED7CC] p-6 sm:p-8 h-56" />
        </div>
      </div>
    );
  }

  if (!profileUser) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#26364A]">Student profile not found</h1>
        <Button onClick={() => navigate("/dashboard")} variant="hero">
          Return to Dashboard
        </Button>
      </div>
    );
  }

  const isVerified = profileUser.verificationStatus === "verified";
  const defaultCover = "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1200&auto=format&fit=crop&q=80";

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424] pb-16">
      {/* Cover Banner */}
      <div className="relative h-64 sm:h-72 lg:h-80 w-full overflow-hidden bg-gradient-to-r from-[#26364A] via-[#35485E] to-[#1E2B3A] border-b border-[#DED7CC]">
        <img
          src={profileUser.coverImage || defaultCover}
          alt="Profile cover banner"
          className="w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-black/30 pointer-events-none" />

        {/* Top Controls Bar: Back button on left, Update Banner on right */}
        <div className="absolute top-4 left-4 right-4 sm:top-6 sm:left-6 sm:right-6 z-20 flex items-center justify-between pointer-events-auto">
          {/* Back button */}
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2.5 bg-white/90 backdrop-blur-md hover:bg-white text-[#26364A] rounded-xl shadow-xs border border-white/40 transition-all hover:scale-105 active:scale-95 flex items-center justify-center"
            title="Go Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          {/* Banner Actions for Own Profile */}
          {isOwnProfile && (
            <div className="flex items-center gap-2">
              <input
                ref={coverFileRef}
                type="file"
                accept="image/*"
                onChange={handleCoverUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={bannerUploading}
                onClick={() => coverFileRef.current?.click()}
                className="px-3.5 py-2 bg-white/95 backdrop-blur-md hover:bg-white text-[#26364A] rounded-xl text-xs font-semibold shadow-sm flex items-center gap-2 border border-white/40 transition-all hover:scale-105 active:scale-95 disabled:opacity-75"
                title="Change cover banner"
              >
                {bannerUploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#C65D3A]" />
                ) : (
                  <Camera className="w-4 h-4 text-[#C65D3A]" />
                )}
                <span>{bannerUploading ? "Updating..." : "Update Banner"}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Profile Content Container */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-16 sm:-mt-20 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Student Bio & Core Actions */}
          <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#DED7CC] shadow-card flex flex-col items-center text-center">
            {/* Avatar */}
            <div className="relative group w-28 h-28 rounded-2xl overflow-hidden border-4 border-white shadow-card bg-[#FAF7F2] shrink-0 mb-4">
              {profileUser.profileImage ? (
                <img
                  src={profileUser.profileImage}
                  alt={profileUser.name}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <div className="w-full h-full bg-[#26364A] text-white flex items-center justify-center font-display text-3xl font-bold">
                  {profileUser.name?.[0]?.toUpperCase() || "S"}
                </div>
              )}

              {isOwnProfile && (
                <>
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={() => avatarFileRef.current?.click()}
                    className="absolute inset-0 bg-black/45 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-[2px] cursor-pointer"
                    title="Change profile photo"
                  >
                    {avatarUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-white" />
                    ) : (
                      <>
                        <Camera className="w-5 h-5 mb-0.5 text-white" />
                        <span className="text-[10px] font-semibold text-white">Change</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </div>

            {/* Name & Verification */}
            <div className="flex items-center gap-1.5 mb-1">
              <h1 className="font-display font-bold text-xl text-[#26364A]">{profileUser.name}</h1>
              {isVerified && <ShieldCheck className="w-5 h-5 text-[#66856A]" title="Verified Student" />}
            </div>

            <p className="text-xs text-[#74706A] flex items-center gap-1 mb-1">
              <GraduationCap className="w-3.5 h-3.5 text-[#C65D3A]" />
              <span>{profileUser.profile?.college || profileUser.college || "University Student"}</span>
            </p>

            <p className="text-xs font-semibold text-[#C65D3A] mb-5">
              {profileUser.profile?.course || "Undergraduate"} {profileUser.profile?.year ? `• ${profileUser.profile?.year}` : ""}
            </p>

            {/* Profile Completion for Own Profile */}
            {isOwnProfile && (
              <div className="w-full bg-[#FAF7F2] rounded-xl p-3.5 border border-[#DED7CC] text-left mb-5">
                <div className="flex justify-between items-center mb-1.5 text-xs">
                  <span className="font-semibold text-[#74706A]">Profile Setup</span>
                  <span className="font-bold text-[#C65D3A]">{completion}%</span>
                </div>
                <div className="h-2 w-full bg-[#F1EAE0] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#C65D3A] rounded-full transition-all duration-500"
                    style={{ width: `${completion}%` }}
                  />
                </div>
              </div>
            )}

            {/* Core Action Buttons */}
            <div className="w-full space-y-2.5">
              {isOwnProfile ? (
                <>
                  <Button
                    variant="hero"
                    onClick={() => navigate("/edit-profile")}
                    className="w-full bg-[#C65D3A] text-white hover:bg-[#A94A2D] text-xs h-10 shadow-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                    Edit Profile Details
                  </Button>

                  {!isVerified && (
                    <Button
                      variant="outline"
                      onClick={() => setShowVerifyModal(true)}
                      className="w-full text-xs h-10 border-[#D6A84F]/40 text-[#8C6B1C] bg-[#D6A84F]/10 hover:bg-[#D6A84F]/20"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-[#D6A84F]" />
                      Verify Student ID
                    </Button>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate("/account-settings")}
                      className="text-xs h-9 border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
                    >
                      <Settings className="w-3.5 h-3.5 mr-1" />
                      Settings
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate("/privacy-settings")}
                      className="text-xs h-9 border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
                    >
                      <Lock className="w-3.5 h-3.5 mr-1" />
                      Privacy
                    </Button>
                  </div>
                </>
              ) : (
                <div className="space-y-2.5 w-full">
                  {/* Connection Button */}
                  {connectionStatus.status === "accepted" ? (
                    <div className="w-full h-10 bg-[#66856A]/10 text-[#66856A] border border-[#66856A]/30 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5">
                      <UserCheck className="w-4 h-4" /> Connected Roommates
                    </div>
                  ) : connectionStatus.status === "pending_sent" ? (
                    <Button
                      variant="outline"
                      disabled={connLoading}
                      onClick={handleCancelConnection}
                      className="w-full text-xs h-10 text-[#C65D3A] border-[#C65D3A]/30 hover:bg-[#C65D3A]/10"
                    >
                      {connLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Clock className="w-3.5 h-3.5 mr-1" />}
                      Request Pending (Click to Cancel)
                    </Button>
                  ) : connectionStatus.status === "pending_received" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="default"
                        disabled={connLoading}
                        onClick={() => handleUpdateConnection("accepted")}
                        className="text-xs h-10 bg-[#66856A] text-white hover:bg-[#526B55]"
                      >
                        <Check className="w-3.5 h-3.5 mr-1" /> Accept
                      </Button>
                      <Button
                        variant="outline"
                        disabled={connLoading}
                        onClick={() => handleUpdateConnection("rejected")}
                        className="text-xs h-10 text-[#B94A48] border-[#DED7CC]"
                      >
                        <X className="w-3.5 h-3.5 mr-1" /> Decline
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="hero"
                      disabled={connLoading}
                      onClick={handleSendConnection}
                      className="w-full bg-[#C65D3A] text-white hover:bg-[#A94A2D] text-xs h-10 shadow-xs"
                    >
                      {connLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <UserPlus className="w-3.5 h-3.5 mr-1" />}
                      Connect as Roommates
                    </Button>
                  )}

                  {/* Message & Bookmark */}
                  <div className="grid grid-cols-4 gap-2">
                    {/* Privacy: chatting is only allowed after the request is accepted */}
                    <Button
                      variant="secondary"
                      disabled={connectionStatus?.status !== "accepted"}
                      title={connectionStatus?.status !== "accepted" ? "Connect first - you can message after they accept" : ""}
                      onClick={() => navigate(`/chat?to=${profileUser._id}&mode=personal`)}
                      className="col-span-3 text-xs h-10 bg-[#26364A] text-white hover:bg-[#1B2735] disabled:opacity-50"
                    >
                      <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                      {connectionStatus?.status === "accepted" ? "Message" : "Connect to message"}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={handleToggleBookmark}
                      className={`h-10 border-[#DED7CC] ${isSaved ? "text-[#C65D3A] bg-[#C65D3A]/10" : "text-[#74706A] hover:bg-[#F1EAE0]"}`}
                      title={isSaved ? "Remove from bookmarks" : "Save bookmark"}
                    >
                      {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Bio, Academic Info, Living Habits */}
          <div className="lg:col-span-2 space-y-6">
            {/* About Student */}
            <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#DED7CC] shadow-card space-y-4">
              <h2 className="font-display font-bold text-lg text-[#26364A] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C65D3A]" />
                About Me
              </h2>
              <p className="text-sm text-[#74706A] leading-relaxed whitespace-pre-line">
                {profileUser.bio || "No student bio added yet."}
              </p>

              {/* Interests & Hobbies */}
              {(profileUser.interests?.length > 0 || profileUser.hobbies?.length > 0) && (
                <div className="pt-4 border-t border-[#DED7CC]/60 space-y-3">
                  {profileUser.interests?.length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold text-[#74706A] uppercase tracking-wider block mb-1.5">
                        Interests & Passions
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {profileUser.interests.map((item, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 bg-[#F1EAE0] text-[#26364A] rounded-lg text-xs font-medium"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {profileUser.hobbies?.length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold text-[#74706A] uppercase tracking-wider block mb-1.5">
                        Hobbies
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {profileUser.hobbies.map((item, idx) => (
                          <span
                            key={idx}
                            className="px-2.5 py-1 bg-[#FAF7F2] border border-[#DED7CC] text-[#74706A] rounded-lg text-xs font-medium"
                          >
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Academic Information */}
            <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#DED7CC] shadow-card space-y-4">
              <h2 className="font-display font-bold text-lg text-[#26364A] flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#C65D3A]" />
                Campus & Academics
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">College / Campus</span>
                  <span className="font-semibold text-sm text-[#26364A] mt-0.5 block">
                    {profileUser.profile?.college || profileUser.college || "N/A"}
                  </span>
                </div>
                <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Degree & Major</span>
                  <span className="font-semibold text-sm text-[#26364A] mt-0.5 block">
                    {profileUser.profile?.course || "N/A"}
                  </span>
                </div>
                <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Academic Year</span>
                  <span className="font-semibold text-sm text-[#26364A] mt-0.5 block">
                    {profileUser.profile?.year || "N/A"}
                  </span>
                </div>
                {profileUser.profile?.branch && (
                  <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#DED7CC]">
                    <span className="text-[#74706A] block text-[11px]">Branch / Department</span>
                    <span className="font-semibold text-sm text-[#26364A] mt-0.5 block">
                      {profileUser.profile.branch}
                    </span>
                  </div>
                )}
                <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Campus Location / City</span>
                  <span className="font-semibold text-sm text-[#26364A] mt-0.5 block">
                    {profileUser.city ? `${profileUser.city}${profileUser.state ? `, ${profileUser.state}` : ""}` : "Campus Vicinity"}
                  </span>
                </div>
              </div>
            </div>

            {/* Roommate & Living Habits */}
            <div className="bg-white rounded-2xl p-6 sm:p-7 border border-[#DED7CC] shadow-card space-y-4">
              <h2 className="font-display font-bold text-lg text-[#26364A] flex items-center gap-2">
                <Home className="w-4 h-4 text-[#C65D3A]" />
                Roommate & Living Preferences
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC] sm:col-span-2">
                  <span className="text-[#74706A] block text-[11px]">Accommodation Intent</span>
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    {profileUser.accommodationIntent?.includes("roommate") && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#26364A] text-white">
                        <Users className="w-3.5 h-3.5 text-[#C65D3A]" />
                        Roommate Seeker (Needs Roommate)
                      </span>
                    )}
                    {profileUser.accommodationIntent?.includes("room") && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#EAE2D7] text-[#26364A]">
                        <Home className="w-3.5 h-3.5 text-[#C65D3A]" />
                        Room / Hostel Seeker (Needs Room / PG)
                      </span>
                    )}
                    {(!profileUser.accommodationIntent || profileUser.accommodationIntent.length === 0) && (
                      <span className="text-xs text-[#74706A] italic">Not specified</span>
                    )}
                  </div>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Monthly Budget</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.budgetRange || "Flexible"}
                  </span>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Preferred Area</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.preferredLocation || "Near College"}
                  </span>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Sleep Schedule</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.sleepSchedule || "Flexible"}
                  </span>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Cleanliness Routine</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.cleanlinessLevel || "Moderate"}
                  </span>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Study Habits</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.studyHabits || "Silent Study / Flexible"}
                  </span>
                </div>
                <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                  <span className="text-[#74706A] block text-[11px]">Smoking / Drinking</span>
                  <span className="font-semibold text-[#26364A] mt-0.5 block">
                    {profileUser.preferences?.smokingPreference || "Non-smoker"}
                  </span>
                </div>
                {profileUser.preferences?.preferredRoomType && (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                    <span className="text-[#74706A] block text-[11px]">Room Type</span>
                    <span className="font-semibold text-[#26364A] mt-0.5 block">
                      {profileUser.preferences.preferredRoomType}
                    </span>
                  </div>
                )}
                {profileUser.preferences?.preferredRoommateGender && (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                    <span className="text-[#74706A] block text-[11px]">Roommate Gender</span>
                    <span className="font-semibold text-[#26364A] mt-0.5 block">
                      {profileUser.preferences.preferredRoommateGender}
                    </span>
                  </div>
                )}
                {profileUser.preferences?.foodPreference && (
                  <div className="p-3 bg-[#FAF7F2] rounded-xl border border-[#DED7CC]">
                    <span className="text-[#74706A] block text-[11px]">Diet / Food</span>
                    <span className="font-semibold text-[#26364A] mt-0.5 block">
                      {profileUser.preferences.foodPreference}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Student Verification Modal */}
      <StudentVerificationModal isOpen={showVerifyModal} onClose={() => setShowVerifyModal(false)} />
    </div>
  );
};

export default Profile;
