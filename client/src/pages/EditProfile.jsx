import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  User,
  Sparkles,
  Heart,
  Save,
  Plus,
  X,
  Link2,
  Globe,
  Check,
  Loader2,
  Eye,
} from "lucide-react";
import { CollegeSearch } from "@/components/CollegeSearch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { syncRoommateProfile } from "@/services/firestore/roommates";
import { QUERY_KEYS } from "@/hooks/useAppData";
import { useToast } from "@/hooks/useToast";

const compressImageFile = (file, { maxWidth, maxHeight, quality }) =>
  new Promise((resolve, reject) => {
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
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });

const normalizeUrl = (val) => {
  const s = String(val || "").trim();
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
};

const inputCls =
  "mt-1.5 h-11 px-3.5 rounded-xl border border-[#DED7CC] bg-[#FAF7F2] text-sm text-[#242424] focus:outline-none focus:border-[#C65D3A] focus:ring-1 focus:ring-[#C65D3A] w-full transition-colors";
const labelCls = "text-xs font-semibold text-[#26364A]";

const EditProfile = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, updateUser } = useAuth();
  const queryClient = useQueryClient();

  const profileFileRef = useRef(null);
  const coverFileRef = useRef(null);
  const profileLoadedRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [coverError, setCoverError] = useState(false);

  const [basic, setBasic] = useState({
    name: "",
    phone: "",
    age: "",
    userType: "Student",
    gender: "",
    city: "",
    state: "",
    college: "",
    course: "",
    year: "",
    branch: "",
    targetCity: "",
    flatType: "",
    coachingOrCompany: "",
  });

  const [bio, setBio] = useState("");
  const [interestInput, setInterestInput] = useState("");
  const [hobbyInput, setHobbyInput] = useState("");
  const [languageInput, setLanguageInput] = useState("");
  const [interests, setInterests] = useState([]);
  const [hobbies, setHobbies] = useState([]);
  const [languages, setLanguages] = useState([]);

  const [socials, setSocials] = useState({
    linkedin: "",
    instagram: "",
    portfolio: "",
  });

  const [prefs, setPrefs] = useState({
    budgetRange: "",
    preferredLocation: "",
    preferredRoomType: "",
    preferredRoommateGender: "",
    foodPreference: "",
    moveInDate: "",
    smokingPreference: "",
    drinkingPreference: "",
    cleanlinessLevel: "",
    sleepSchedule: "",
    studyHabits: "",
    guestPolicy: "",
    petsPreference: "",
  });

  const [accommodationIntent, setAccommodationIntent] = useState([]);

  const toggleIntent = (intentKey) => {
    setAccommodationIntent((prev) =>
      prev.includes(intentKey) ? prev.filter((k) => k !== intentKey) : [...prev, intentKey]
    );
  };

  useEffect(() => {
    setAvatarError(false);
  }, [user?.profileImage]);

  useEffect(() => {
    setCoverError(false);
  }, [user?.coverImage]);

  useEffect(() => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (profileLoadedRef.current) return;
    profileLoadedRef.current = true;

    const loadProfile = async () => {
      try {
        const res = await api.get("/api/profile");
        const u = res.user;

        setBasic({
          name: u.name || "",
          phone: u.phone || "",
          userType: u.userType || "Student",
          age: u.age ?? "",
          gender: u.gender || "",
          city: u.city || "",
          state: u.state || "",
          college: u.profile?.college || "",
          course: u.profile?.course || "",
          year: u.profile?.year || "",
          branch: u.profile?.branch || "",
          targetCity: u.profile?.targetCity || "",
          flatType: u.profile?.flatType || "",
          coachingOrCompany: u.profile?.coachingOrCompany || "",
        });

        setAccommodationIntent(u.accommodationIntent || []);
        setBio(u.bio || "");
        setInterests(u.interests || []);
        setHobbies(u.hobbies || []);
        setLanguages(u.languages || []);

        setSocials({
          linkedin: u.socialLinks?.linkedin || "",
          instagram: u.socialLinks?.instagram || "",
          portfolio: u.socialLinks?.portfolio || "",
        });

        setPrefs({
          budgetRange: u.preferences?.budgetRange || "",
          preferredLocation: u.preferences?.preferredLocation || "",
          preferredRoomType: u.preferences?.preferredRoomType || "",
          preferredRoommateGender: u.preferences?.preferredRoommateGender || "",
          foodPreference: u.preferences?.foodPreference || "",
          moveInDate: u.preferences?.moveInDate || "",
          smokingPreference: u.preferences?.smokingPreference || "",
          drinkingPreference: u.preferences?.drinkingPreference || "",
          cleanlinessLevel: u.preferences?.cleanlinessLevel || "",
          sleepSchedule: u.preferences?.sleepSchedule || "",
          studyHabits: u.preferences?.studyHabits || "",
          guestPolicy: u.preferences?.guestPolicy || "",
          petsPreference: u.preferences?.petsPreference || "",
        });
      } catch (err) {
        toast({
          title: "Error loading profile data",
          description: err.message,
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [user, navigate, toast]);

  const handlePickedImage = async (type, e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      toast({ title: "Invalid file", description: "Please select an image (JPG, PNG, WebP).", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Image size must be under 10MB.", variant: "destructive" });
      return;
    }

    setImageUploading(true);
    try {
      const imageUrl = await compressImageFile(
        file,
        type === "profile"
          ? { maxWidth: 640, maxHeight: 640, quality: 0.82 }
          : { maxWidth: 1600, maxHeight: 900, quality: 0.8 }
      );
      const res = await api.post("/api/profile/image", { type, imageUrl });
      updateUser(res.user);
      syncRoommateProfile(res.user).catch(() => {});
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
      toast({
        title: "Success",
        description: `Your ${type === "profile" ? "profile photo" : "banner"} was updated.`,
      });
    } catch (err) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setImageUploading(false);
    }
  };

  const addTag = (val, setVal, list, setList) => {
    const trimmed = val.trim();
    if (trimmed && !list.includes(trimmed)) {
      setList([...list, trimmed]);
      setVal("");
    }
  };

  const handleSaveGeneral = async (e) => {
    if (e) e.preventDefault();
    if (!basic.name || basic.name.trim().length < 2) {
      toast({ title: "Name required", description: "Full name must be at least 2 characters.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const sanitizedBasic = {
        ...basic,
        name: basic.name.trim(),
        age: basic.age === "" ? null : Number(basic.age),
      };
      const normalizedSocials = {
        linkedin: normalizeUrl(socials.linkedin),
        instagram: String(socials.instagram || "").trim(),
        portfolio: normalizeUrl(socials.portfolio),
      };
      setSocials(normalizedSocials);

      const res = await api.put("/api/profile", {
        ...sanitizedBasic,
        bio,
        interests,
        hobbies,
        languages,
        socialLinks: normalizedSocials,
        accommodationIntent,
      });
      updateUser(res.user);
      syncRoommateProfile(res.user).catch(() => {});
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
      toast({ title: "Profile saved successfully!" });
    } catch (err) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreferences = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put("/api/profile/preferences", {
        ...prefs,
        accommodationIntent,
      });
      updateUser(res.user);
      syncRoommateProfile(res.user).catch(() => {});
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.users });
      toast({ title: "Preferences saved successfully!" });
    } catch (err) {
      toast({ title: "Save failed", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin" />
      </div>
    );
  }

  const defaultCover =
    "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1200&auto=format&fit=crop&q=80";

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424] pb-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/profile")}
              className="w-10 h-10 bg-white hover:bg-[#F1EAE0] text-[#26364A] flex items-center justify-center rounded-xl shadow-xs border border-[#DED7CC] transition-colors"
              aria-label="Back to profile"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="font-display text-2xl font-bold text-[#26364A]">Edit Profile</h1>
              <p className="text-xs text-[#74706A]">Keep your campus details and roommate preferences up to date</p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate("/profile")}
            className="border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0] text-xs"
          >
            <Eye className="w-3.5 h-3.5 mr-1.5" />
            View Profile
          </Button>
        </div>

        {/* Hidden File Inputs */}
        <input
          type="file"
          ref={profileFileRef}
          className="hidden"
          accept="image/*"
          onChange={(e) => handlePickedImage("profile", e)}
        />
        <input
          type="file"
          ref={coverFileRef}
          className="hidden"
          accept="image/*"
          onChange={(e) => handlePickedImage("cover", e)}
        />

        {/* Cover & Avatar Editor */}
        <div className="relative">
          <div
            className="relative h-52 sm:h-56 w-full rounded-2xl overflow-hidden bg-gradient-to-r from-[#26364A] via-[#35485E] to-[#1E2B3A] border border-[#DED7CC] group cursor-pointer shadow-card"
            onClick={() => !imageUploading && coverFileRef.current?.click()}
          >
            {!coverError && (
              <img
                src={user?.coverImage || defaultCover}
                alt="Cover"
                className="w-full h-full object-cover"
                onError={() => setCoverError(true)}
              />
            )}
            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="bg-white/95 text-[#26364A] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 shadow-sm">
                {imageUploading ? <Loader2 className="w-4 h-4 animate-spin text-[#C65D3A]" /> : <Camera className="w-4 h-4 text-[#C65D3A]" />}
                <span>Change Cover Banner</span>
              </span>
            </div>
          </div>

          <div className="flex items-end gap-4 -mt-14 pl-5 sm:pl-8 relative z-10">
            <div
              className="relative w-28 h-28 rounded-2xl overflow-hidden border-4 border-white shadow-card bg-[#FAF7F2] group cursor-pointer"
              onClick={() => !imageUploading && profileFileRef.current?.click()}
            >
              {user?.profileImage && !avatarError ? (
                <img
                  src={user.profileImage}
                  alt="Avatar"
                  className="w-full h-full object-cover"
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <div className="w-full h-full bg-[#26364A] flex items-center justify-center text-white font-display text-3xl font-bold">
                  {user?.name?.[0]?.toUpperCase() || "S"}
                </div>
              )}
              <div className="absolute inset-0 bg-black/45 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white">
                {imageUploading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <>
                    <Camera className="w-5 h-5 mb-0.5" />
                    <span className="text-[10px] font-semibold">Change</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Form Tabs */}
        <Tabs defaultValue="basic" className="w-full pt-2">
          <TabsList className="grid w-full grid-cols-3 bg-[#F1EAE0] rounded-xl p-1 border border-[#DED7CC] h-11">
            <TabsTrigger
              value="basic"
              className="flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-[#74706A] data-[state=active]:bg-white data-[state=active]:text-[#26364A] data-[state=active]:shadow-xs"
            >
              <User className="w-3.5 h-3.5" /> Basic Info
            </TabsTrigger>
            <TabsTrigger
              value="about"
              className="flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-[#74706A] data-[state=active]:bg-white data-[state=active]:text-[#26364A] data-[state=active]:shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" /> About & Tags
            </TabsTrigger>
            <TabsTrigger
              value="prefs"
              className="flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold text-[#74706A] data-[state=active]:bg-white data-[state=active]:text-[#26364A] data-[state=active]:shadow-xs"
            >
              <Heart className="w-3.5 h-3.5" /> Preferences
            </TabsTrigger>
          </TabsList>

          {/* Basic Info Tab */}
          <TabsContent value="basic">
            <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#DED7CC] shadow-card mt-4">
              <form onSubmit={handleSaveGeneral} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <Label htmlFor="name" className={labelCls}>Full Name</Label>
                    <Input id="name" value={basic.name} onChange={(e) => setBasic({ ...basic, name: e.target.value })} className={inputCls} required />
                  </div>
                  <div>
                    <Label htmlFor="phone" className={labelCls}>Phone Number</Label>
                    <Input id="phone" value={basic.phone} onChange={(e) => setBasic({ ...basic, phone: e.target.value })} className={inputCls} placeholder="+91 ..." />
                  </div>
                  <div>
                    <Label htmlFor="userType" className={labelCls}>User Category / Role</Label>
                    <select id="userType" value={basic.userType} onChange={(e) => setBasic({ ...basic, userType: e.target.value })} className={inputCls}>
                      <option value="Student">Student (Default)</option>
                      <option value="Aspirant">Aspirant / Exam Prepper</option>
                      <option value="Working Professional">Working Professional</option>
                      <option value="Relocating">Relocating / Job Seeker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="age" className={labelCls}>Age</Label>
                    <Input id="age" type="number" min={16} max={100} value={basic.age} onChange={(e) => setBasic({ ...basic, age: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="gender" className={labelCls}>Gender</Label>
                    <select id="gender" value={basic.gender} onChange={(e) => setBasic({ ...basic, gender: e.target.value })} className={inputCls}>
                      <option value="">Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Non-binary">Non-binary</option>
                      <option value="Other">Other</option>
                      <option value="Prefer not to say">Prefer not to say</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="city" className={labelCls}>City</Label>
                    <Input id="city" value={basic.city} onChange={(e) => setBasic({ ...basic, city: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="state" className={labelCls}>State</Label>
                    <Input id="state" value={basic.state} onChange={(e) => setBasic({ ...basic, state: e.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="college" className={labelCls}>College / University</Label>
                    <CollegeSearch
                      id="college"
                      className="mt-1.5"
                      value={basic.college}
                      onChange={(v) => setBasic({ ...basic, college: v })}
                      inputClassName="w-full h-11 px-3.5 rounded-xl border border-[#DED7CC] bg-[#FAF7F2] text-sm focus:outline-none focus:border-[#C65D3A] focus:ring-1 focus:ring-[#C65D3A]"
                    />
                  </div>
                  <div>
                    <Label htmlFor="course" className={labelCls}>Course / Major</Label>
                    <Input id="course" value={basic.course} onChange={(e) => setBasic({ ...basic, course: e.target.value })} className={inputCls} placeholder="e.g. B.Tech, MBA" />
                  </div>
                  <div>
                    <Label htmlFor="branch" className={labelCls}>Branch / Department</Label>
                    <Input id="branch" value={basic.branch} onChange={(e) => setBasic({ ...basic, branch: e.target.value })} placeholder="e.g. Computer Science" className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="year" className={labelCls}>Year of Study</Label>
                    <select id="year" value={basic.year} onChange={(e) => setBasic({ ...basic, year: e.target.value })} className={inputCls}>
                      <option value="">Select Year of Study</option>
                      <option value="Freshman / 1st Year">Freshman / 1st Year</option>
                      <option value="Sophomore / 2nd Year">Sophomore / 2nd Year</option>
                      <option value="Junior / 3rd Year">Junior / 3rd Year</option>
                      <option value="Senior / 4th Year">Senior / 4th Year</option>
                      <option value="Graduate / Masters">Graduate / Masters</option>
                      <option value="PhD / Doctorate">PhD / Doctorate</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-3">
                  <Button type="submit" disabled={saving} className="bg-[#C65D3A] hover:bg-[#A94A2D] text-white h-10 px-6 rounded-xl text-xs font-semibold">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
                    Save Changes
                  </Button>
                </div>
              </form>
            </div>
          </TabsContent>

          {/* About & Tags Tab */}
          <TabsContent value="about">
            <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#DED7CC] shadow-card mt-4">
              <form onSubmit={handleSaveGeneral} className="space-y-6">
                <div>
                  <Label htmlFor="bio" className={labelCls}>Short Bio</Label>
                  <Textarea
                    id="bio"
                    rows={4}
                    maxLength={500}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="mt-1.5 rounded-xl border border-[#DED7CC] bg-[#FAF7F2] focus:outline-none focus:border-[#C65D3A] focus:ring-1 focus:ring-[#C65D3A] p-3.5 text-sm"
                    placeholder="Tell other students about yourself..."
                  />
                  <span className="text-[11px] text-[#74706A] block text-right mt-1">{bio.length}/500</span>
                </div>

                {/* Interests */}
                <div className="space-y-2">
                  <Label className={labelCls}>Interests</Label>
                  <div className="flex gap-2">
                    <Input
                      value={interestInput}
                      onChange={(e) => setInterestInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag(interestInput, setInterestInput, interests, setInterests))}
                      placeholder="e.g. Coding, Cricket, AI"
                      className="h-10 rounded-xl border-[#DED7CC] bg-[#FAF7F2]"
                    />
                    <Button type="button" variant="outline" onClick={() => addTag(interestInput, setInterestInput, interests, setInterests)} className="h-10 border-[#DED7CC]">
                      <Plus className="w-4 h-4 mr-1" /> Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {interests.map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1.5 bg-[#F1EAE0] text-[#26364A] px-3 py-1 rounded-full text-xs font-medium">
                        {tag}
                        <button type="button" onClick={() => setInterests(interests.filter((i) => i !== tag))} className="hover:text-[#B94A48]">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Hobbies */}
                <div className="space-y-2">
                  <Label className={labelCls}>Hobbies</Label>
                  <div className="flex gap-2">
                    <Input
                      value={hobbyInput}
                      onChange={(e) => setHobbyInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag(hobbyInput, setHobbyInput, hobbies, setHobbies))}
                      placeholder="e.g. Painting, Reading, Hiking"
                      className="h-10 rounded-xl border-[#DED7CC] bg-[#FAF7F2]"
                    />
                    <Button type="button" variant="outline" onClick={() => addTag(hobbyInput, setHobbyInput, hobbies, setHobbies)} className="h-10 border-[#DED7CC]">
                      <Plus className="w-4 h-4 mr-1" /> Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {hobbies.map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1.5 bg-[#FAF7F2] border border-[#DED7CC] text-[#26364A] px-3 py-1 rounded-full text-xs font-medium">
                        {tag}
                        <button type="button" onClick={() => setHobbies(hobbies.filter((h) => h !== tag))} className="hover:text-[#B94A48]">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Languages */}
                <div className="space-y-2">
                  <Label className={labelCls}>Languages Spoken</Label>
                  <div className="flex gap-2">
                    <Input
                      value={languageInput}
                      onChange={(e) => setLanguageInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag(languageInput, setLanguageInput, languages, setLanguages))}
                      placeholder="e.g. English, Hindi"
                      className="h-10 rounded-xl border-[#DED7CC] bg-[#FAF7F2]"
                    />
                    <Button type="button" variant="outline" onClick={() => addTag(languageInput, setLanguageInput, languages, setLanguages)} className="h-10 border-[#DED7CC]">
                      <Plus className="w-4 h-4 mr-1" /> Add
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {languages.map((tag) => (
                      <span key={tag} className="inline-flex items-center gap-1.5 bg-[#FAF7F2] border border-[#DED7CC] text-[#74706A] px-3 py-1 rounded-full text-xs font-medium">
                        {tag}
                        <button type="button" onClick={() => setLanguages(languages.filter((l) => l !== tag))} className="hover:text-[#B94A48]">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Social Links */}
                <div className="space-y-4 pt-4 border-t border-[#DED7CC]">
                  <h3 className="font-display font-bold text-sm text-[#26364A] flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#C65D3A]" /> Social Profiles
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="linkedin" className={labelCls}>LinkedIn URL</Label>
                      <Input id="linkedin" value={socials.linkedin} onChange={(e) => setSocials({ ...socials, linkedin: e.target.value })} className={inputCls} placeholder="https://linkedin.com/in/username" />
                    </div>
                    <div>
                      <Label htmlFor="instagram" className={labelCls}>Instagram Username</Label>
                      <Input id="instagram" value={socials.instagram} onChange={(e) => setSocials({ ...socials, instagram: e.target.value })} className={inputCls} placeholder="@username" />
                    </div>
                    <div className="md:col-span-2">
                      <Label htmlFor="portfolio" className={labelCls}>Portfolio Website</Label>
                      <div className="relative">
                        <Globe className="w-4 h-4 text-[#74706A] absolute left-3 top-4" />
                        <Input id="portfolio" value={socials.portfolio} onChange={(e) => setSocials({ ...socials, portfolio: e.target.value })} className={`${inputCls} pl-9`} placeholder="https://mywebsite.com" />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-3">
                  <Button type="submit" disabled={saving} className="bg-[#C65D3A] hover:bg-[#A94A2D] text-white h-10 px-6 rounded-xl text-xs font-semibold">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
                    Save Changes
                  </Button>
                </div>
              </form>
            </div>
          </TabsContent>

          {/* Preferences Tab */}
          <TabsContent value="prefs">
            <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#DED7CC] shadow-card mt-4">
              <form onSubmit={handleSavePreferences} className="space-y-6">
                <div className="bg-[#FAF7F2] rounded-xl p-4 border border-[#DED7CC] space-y-3">
                  <div>
                    <Label className="text-xs font-bold uppercase tracking-wider text-[#26364A] block">Accommodation Intent</Label>
                    <p className="text-xs text-[#74706A] mt-0.5">Select your campus housing category (you can pick both).</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { key: "roommate", title: "I need a roommate", badge: "Roommate Seeker", desc: "Have a room and looking for a roommate." },
                      { key: "room", title: "I need a room or hostel", badge: "Room / Hostel Seeker", desc: "Looking for a rented room, flat, PG, or hostel." },
                    ].map((opt) => {
                      const active = accommodationIntent.includes(opt.key);
                      return (
                        <div
                          key={opt.key}
                          onClick={() => toggleIntent(opt.key)}
                          className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer select-none ${
                            active ? "border-[#C65D3A] bg-[#C65D3A]/5" : "border-[#DED7CC] bg-white hover:bg-[#FAF7F2]"
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 border ${
                              active ? "bg-[#C65D3A] border-[#C65D3A] text-white" : "border-[#DED7CC] bg-white"
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                          </div>
                          <div>
                            <span className="font-bold text-xs text-[#26364A] block">{opt.title}</span>
                            <p className="text-[11px] text-[#74706A] mt-0.5">{opt.desc}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <Label htmlFor="budget" className={labelCls}>Monthly Budget Range</Label>
                    <Input id="budget" value={prefs.budgetRange} onChange={(e) => setPrefs({ ...prefs, budgetRange: e.target.value })} placeholder="e.g. ₹5000 - ₹8000" className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="location" className={labelCls}>Preferred Location</Label>
                    <Input id="location" value={prefs.preferredLocation} onChange={(e) => setPrefs({ ...prefs, preferredLocation: e.target.value })} placeholder="e.g. Knowledge Park 3, Near Campus" className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="movein" className={labelCls}>Target Move-in Date</Label>
                    <Input id="movein" value={prefs.moveInDate} onChange={(e) => setPrefs({ ...prefs, moveInDate: e.target.value })} placeholder="e.g. Aug 2026" className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="roomType" className={labelCls}>Preferred Room Type</Label>
                    <select id="roomType" value={prefs.preferredRoomType} onChange={(e) => setPrefs({ ...prefs, preferredRoomType: e.target.value })} className={inputCls}>
                      <option value="">Any Room Type</option>
                      <option value="Single Private Room">Single Private Room</option>
                      <option value="Shared Double Room">Shared Double Room</option>
                      <option value="Shared Triple Room">Shared Triple Room</option>
                      <option value="Entire Apartment / Flat">Entire Apartment / Flat</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="roommateGender" className={labelCls}>Roommate Gender Preference</Label>
                    <select id="roommateGender" value={prefs.preferredRoommateGender} onChange={(e) => setPrefs({ ...prefs, preferredRoommateGender: e.target.value })} className={inputCls}>
                      <option value="">No Preference / Any</option>
                      <option value="Same Gender Only">Same Gender Only</option>
                      <option value="Male Only">Male Only</option>
                      <option value="Female Only">Female Only</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="foodPref" className={labelCls}>Diet / Food Preference</Label>
                    <select id="foodPref" value={prefs.foodPreference} onChange={(e) => setPrefs({ ...prefs, foodPreference: e.target.value })} className={inputCls}>
                      <option value="">No Preference</option>
                      <option value="Vegetarian Only">Vegetarian Only</option>
                      <option value="Vegan Only">Vegan Only</option>
                      <option value="Non-Vegetarian Friendly">Non-Vegetarian Friendly</option>
                      <option value="Halal">Halal</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="cleanliness" className={labelCls}>Cleanliness Level</Label>
                    <select id="cleanliness" value={prefs.cleanlinessLevel} onChange={(e) => setPrefs({ ...prefs, cleanlinessLevel: e.target.value })} className={inputCls}>
                      <option value="">Select option</option>
                      <option value="Clean & Tidy">Clean & Tidy</option>
                      <option value="Moderate">Moderate</option>
                      <option value="Relaxed">Relaxed</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="sleep" className={labelCls}>Sleep Schedule</Label>
                    <select id="sleep" value={prefs.sleepSchedule} onChange={(e) => setPrefs({ ...prefs, sleepSchedule: e.target.value })} className={inputCls}>
                      <option value="">Select option</option>
                      <option value="Early Bird">Early Bird</option>
                      <option value="Night Owl">Night Owl</option>
                      <option value="Flexible">Flexible</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="study" className={labelCls}>Study Habits</Label>
                    <select id="study" value={prefs.studyHabits} onChange={(e) => setPrefs({ ...prefs, studyHabits: e.target.value })} className={inputCls}>
                      <option value="">Select option</option>
                      <option value="Quiet">Quiet</option>
                      <option value="Group Study">Group Study</option>
                      <option value="Flexible">Flexible</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="smoking" className={labelCls}>Smoking Preference</Label>
                    <select id="smoking" value={prefs.smokingPreference} onChange={(e) => setPrefs({ ...prefs, smokingPreference: e.target.value })} className={inputCls}>
                      <option value="">Select option</option>
                      <option value="Non-smoker">Non-smoker</option>
                      <option value="Social Smoker">Social Smoker</option>
                      <option value="Regular Smoker">Regular Smoker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="drinking" className={labelCls}>Drinking Preference</Label>
                    <select id="drinking" value={prefs.drinkingPreference} onChange={(e) => setPrefs({ ...prefs, drinkingPreference: e.target.value })} className={inputCls}>
                      <option value="">Select option</option>
                      <option value="Non-drinker">Non-drinker</option>
                      <option value="Social Drinker">Social Drinker</option>
                      <option value="Regular Drinker">Regular Drinker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="guests" className={labelCls}>Guest Policy</Label>
                    <Input id="guests" value={prefs.guestPolicy} onChange={(e) => setPrefs({ ...prefs, guestPolicy: e.target.value })} placeholder="e.g. Weekends only" className={inputCls} />
                  </div>
                  <div>
                    <Label htmlFor="pets" className={labelCls}>Pets Preference</Label>
                    <Input id="pets" value={prefs.petsPreference} onChange={(e) => setPrefs({ ...prefs, petsPreference: e.target.value })} placeholder="e.g. No pets" className={inputCls} />
                  </div>
                </div>

                <div className="flex justify-end pt-3">
                  <Button type="submit" disabled={saving} className="bg-[#C65D3A] hover:bg-[#A94A2D] text-white h-10 px-6 rounded-xl text-xs font-semibold">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Save className="w-4 h-4 mr-1.5" />}
                    Save Preferences
                  </Button>
                </div>
              </form>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default EditProfile;
