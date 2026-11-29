import { useState, useEffect, useRef } from "react";
import { CollegeSearch } from "@/components/CollegeSearch";
import { useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { useToast } from "@/hooks/useToast";
import { Loader2 } from "lucide-react";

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

const EditProfile = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, updateUser } = useAuth();

  const profileFileRef = useRef(null);
  const coverFileRef = useRef(null);
  const profileLoadedRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [imageUploading, setImageUploading] = useState(false);

  // Form states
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
  const [interests, setInterests] = useState([]);
  const [hobbies, setHobbies] = useState([]);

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
      prev.includes(intentKey)
        ? prev.filter((k) => k !== intentKey)
        : [...prev, intentKey]
    );
  };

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
          age: u.age || "",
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

  // Handle image updates (Profile/Cover)
  const handlePickedImage = async (type, file) => {
    if (!file) return;
    setImageUploading(true);
    try {
      const imageUrl = await compressImageFile(
        file,
        type === "profile"
          ? { maxWidth: 640, maxHeight: 640, quality: 0.82 }
          : { maxWidth: 1600, maxHeight: 900, quality: 0.8 }
      );

      const res = await api.post("/api/profile/image", {
        type,
        imageUrl,
      });
      updateUser(res.user);
      toast({
        title: "Success",
        description: `Your ${type === "profile" ? "profile photo" : "banner"} was updated.`,
      });
    } catch (err) {
      toast({
        title: "Upload failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setImageUploading(false);
    }
  };

  // Add Tags
  const addInterest = () => {
    if (interestInput.trim() && !interests.includes(interestInput.trim())) {
      setInterests([...interests, interestInput.trim()]);
      setInterestInput("");
    }
  };

  const removeInterest = (tag) => {
    setInterests(interests.filter((i) => i !== tag));
  };

  const addHobby = () => {
    if (hobbyInput.trim() && !hobbies.includes(hobbyInput.trim())) {
      setHobbies([...hobbies, hobbyInput.trim()]);
      setHobbyInput("");
    }
  };

  const removeHobby = (tag) => {
    setHobbies(hobbies.filter((h) => h !== tag));
  };

  // Save General Profile Data
  const handleSaveGeneral = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const sanitizedBasic = {
        ...basic,
        age: basic.age === "" ? null : Number(basic.age),
      };
      const res = await api.put("/api/profile", {
        ...sanitizedBasic,
        bio,
        interests,
        hobbies,
        socialLinks: socials,
        accommodationIntent,
      });
      updateUser(res.user);
      toast({ title: "Profile saved successfully!" });
    } catch (err) {
      toast({
        title: "Save failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  // Save Preferences Data
  const handleSavePreferences = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const res = await api.put("/api/profile/preferences", {
        ...prefs,
        accommodationIntent,
      });
      updateUser(res.user);
      toast({ title: "Preferences saved successfully!" });
    } catch (err) {
      toast({
        title: "Save failed",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-16">
      <div className="max-w-4xl mx-auto px-margin-mobile md:px-gutter pt-8 space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigate("/profile")}
            className="w-11 h-11 bg-surface-bright/90 backdrop-blur-md hover:bg-surface text-on-surface flex items-center justify-center rounded-full shadow-md border border-outline-variant/10 transition-transform active:scale-95"
          >
            <span className="material-symbols-outlined">arrow_back</span>
          </button>
          <h1 className="font-headline-lg text-headline-lg text-on-surface">Edit Profile</h1>
        </div>

        {/* Hidden File Inputs */}
        <input
          type="file"
          ref={profileFileRef}
          className="hidden"
          accept="image/*"
          onChange={(e) => handlePickedImage("profile", e.target.files[0])}
        />
        <input
          type="file"
          ref={coverFileRef}
          className="hidden"
          accept="image/*"
          onChange={(e) => handlePickedImage("cover", e.target.files[0])}
        />

        {/* Cover Photo Editor */}
        <div
          className="relative h-56 w-full rounded-[2rem] overflow-hidden bg-surface-container-high border border-outline-variant/10 group cursor-pointer shadow-sm hover:shadow-md transition-shadow"
          onClick={() => !imageUploading && coverFileRef.current?.click()}
        >
          <img
            src={user?.coverImage || "https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1200&q=80"}
            alt="Cover"
            className="w-full h-full object-cover"
          />
          {imageUploading ? (
            <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white animate-spin" />
            </div>
          ) : (
            <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
              <span className="bg-surface-bright/95 text-on-surface px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-2 border border-outline-variant/10 shadow-sm">
                <span className="material-symbols-outlined text-primary text-lg">image</span>
                Change Cover Banner
              </span>
            </div>
          )}
        </div>

        {/* Avatar Photo Editor */}
        <div className="flex flex-col sm:flex-row items-center gap-6 -mt-20 sm:pl-8 relative z-10">
          <div
            className="relative w-36 h-36 rounded-full overflow-hidden border-4 border-surface shadow-md bg-surface-container-high group cursor-pointer ring-4 ring-primary/5 hover:ring-primary/10 transition-all"
            onClick={() => !imageUploading && profileFileRef.current?.click()}
          >
            {user?.profileImage ? (
              <img
                src={user.profileImage}
                alt="Avatar"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-primary/80 to-secondary flex items-center justify-center text-on-primary font-display text-4xl font-bold">
                {user?.name?.[0]?.toUpperCase() || "U"}
              </div>
            )}
            {imageUploading ? (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                <Loader2 className="w-6 h-6 text-white animate-spin" />
              </div>
            ) : (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="material-symbols-outlined text-white text-2xl animate-pulse">photo_camera</span>
              </div>
            )}
          </div>
        </div>

        {/* Edit Profile Form Tabs */}
        <Tabs defaultValue="basic" className="w-full pt-6">
          <TabsList className="grid w-full grid-cols-3 bg-surface-container-high rounded-full p-1 border border-outline-variant/10 h-12">
            <TabsTrigger value="basic" className="flex items-center justify-center gap-2 rounded-full font-title-md text-sm py-2 text-on-surface-variant data-[state=active]:bg-surface data-[state=active]:text-on-surface data-[state=active]:shadow-sm">
              <span className="material-symbols-outlined text-lg">person</span> Basic Info
            </TabsTrigger>
            <TabsTrigger value="about" className="flex items-center justify-center gap-2 rounded-full font-title-md text-sm py-2 text-on-surface-variant data-[state=active]:bg-surface data-[state=active]:text-on-surface data-[state=active]:shadow-sm">
              <span className="material-symbols-outlined text-lg">stars</span> About & Tags
            </TabsTrigger>
            <TabsTrigger value="prefs" className="flex items-center justify-center gap-2 rounded-full font-title-md text-sm py-2 text-on-surface-variant data-[state=active]:bg-surface data-[state=active]:text-on-surface data-[state=active]:shadow-sm">
              <span className="material-symbols-outlined text-lg">favorite</span> Preferences
            </TabsTrigger>
          </TabsList>

          {/* Basic Info Content */}
          <TabsContent value="basic">
            <div className="bg-surface-container-lowest rounded-3xl p-8 border border-outline-variant/15 shadow-[0_4px_40px_rgba(0,0,0,0.03)] mt-6">
              <form onSubmit={handleSaveGeneral} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <Label htmlFor="name" className="font-title-md text-xs text-on-surface-variant">Full Name</Label>
                    <Input
                      id="name"
                      value={basic.name}
                      onChange={(e) => setBasic({ ...basic, name: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="phone" className="font-title-md text-xs text-on-surface-variant">Phone Number</Label>
                    <Input
                      id="phone"
                      value={basic.phone}
                      onChange={(e) => setBasic({ ...basic, phone: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="userType" className="font-title-md text-xs text-on-surface-variant">User Category / Role</Label>
                    <select
                      id="userType"
                      value={basic.userType}
                      onChange={(e) => setBasic({ ...basic, userType: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="Student">Student (Default)</option>
                      <option value="Aspirant">Aspirant / Exam Prepper</option>
                      <option value="Working Professional">Working Professional</option>
                      <option value="Relocating">Relocating / Job Seeker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="age" className="font-title-md text-xs text-on-surface-variant">Age</Label>
                    <Input
                      id="age"
                      type="number"
                      value={basic.age}
                      onChange={(e) => setBasic({ ...basic, age: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="gender" className="font-title-md text-xs text-on-surface-variant">Gender</Label>
                    <select
                      id="gender"
                      value={basic.gender}
                      onChange={(e) => setBasic({ ...basic, gender: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Non-binary">Non-binary</option>
                      <option value="Other">Other</option>
                      <option value="Prefer not to say">Prefer not to say</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="city" className="font-title-md text-xs text-on-surface-variant">City</Label>
                    <Input
                      id="city"
                      value={basic.city}
                      onChange={(e) => setBasic({ ...basic, city: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="state" className="font-title-md text-xs text-on-surface-variant">State</Label>
                    <Input
                      id="state"
                      value={basic.state}
                      onChange={(e) => setBasic({ ...basic, state: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="college" className="font-title-md text-xs text-on-surface-variant">College / University</Label>
                    <CollegeSearch
                      id="college"
                      className="mt-1.5"
                      value={basic.college}
                      onChange={(v) => setBasic({ ...basic, college: v })}
                      inputClassName="w-full h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="course" className="font-title-md text-xs text-on-surface-variant">Course / Major</Label>
                    <Input
                      id="course"
                      value={basic.course}
                      onChange={(e) => setBasic({ ...basic, course: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="branch" className="font-title-md text-xs text-on-surface-variant">Branch / Department</Label>
                    <Input
                      id="branch"
                      value={basic.branch}
                      onChange={(e) => setBasic({ ...basic, branch: e.target.value })}
                      placeholder="e.g. Computer Science, Mechanical"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="year" className="font-title-md text-xs text-on-surface-variant">Year of Study</Label>
                    <select
                      id="year"
                      value={basic.year}
                      onChange={(e) => setBasic({ ...basic, year: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright text-on-surface focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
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

                <div className="flex justify-end pt-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-12 px-6 bg-primary text-on-primary hover:bg-primary/95 transition-colors rounded-xl font-title-md text-sm flex items-center justify-center gap-2 shadow-sm shadow-primary/10"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="material-symbols-outlined text-lg">save</span>} Save Changes
                  </button>
                </div>
              </form>
            </div>
          </TabsContent>

          {/* About & Tags Content */}
          <TabsContent value="about">
            <div className="bg-surface-container-lowest rounded-3xl p-8 border border-outline-variant/15 shadow-[0_4px_40px_rgba(0,0,0,0.03)] mt-6">
              <form onSubmit={handleSaveGeneral} className="space-y-6">
                <div>
                  <Label htmlFor="bio" className="font-title-md text-xs text-on-surface-variant">Short Bio</Label>
                  <Textarea
                    id="bio"
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="mt-1.5 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors resize-none p-4 w-full text-sm leading-relaxed"
                    placeholder="Tell other students about yourself..."
                  />
                </div>

                {/* Interests Tags */}
                <div className="space-y-2">
                  <Label className="font-title-md text-xs text-on-surface-variant">Interests</Label>
                  <div className="flex gap-3">
                    <Input
                      value={interestInput}
                      onChange={(e) => setInterestInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addInterest())}
                      placeholder="e.g. Gaming, Coding, Football"
                      className="h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                    <button
                      type="button"
                      onClick={addInterest}
                      className="h-12 px-5 border border-outline-variant text-on-surface hover:bg-surface-container transition-colors rounded-xl font-title-md text-sm flex items-center justify-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-lg">add</span> Add
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {interests.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 bg-surface-container text-on-surface-variant border border-outline-variant/20 px-3.5 py-1.5 rounded-full font-label-caps text-xs"
                      >
                        {tag}
                        <button type="button" onClick={() => removeInterest(tag)} className="text-on-surface-variant hover:text-on-surface ml-1">
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Hobbies Tags */}
                <div className="space-y-2">
                  <Label className="font-title-md text-xs text-on-surface-variant">Hobbies</Label>
                  <div className="flex gap-3">
                    <Input
                      value={hobbyInput}
                      onChange={(e) => setHobbyInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addHobby())}
                      placeholder="e.g. Painting, Reading, Hiking"
                      className="h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                    <button
                      type="button"
                      onClick={addHobby}
                      className="h-12 px-5 border border-outline-variant text-on-surface hover:bg-surface-container transition-colors rounded-xl font-title-md text-sm flex items-center justify-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-lg">add</span> Add
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {hobbies.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 bg-primary/5 border border-primary/20 text-primary px-3.5 py-1.5 rounded-full font-label-caps text-xs"
                      >
                        {tag}
                        <button type="button" onClick={() => removeHobby(tag)} className="text-primary hover:text-primary-container ml-1">
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Social Links */}
                <div className="space-y-4 pt-6 border-t border-outline-variant/10">
                  <h3 className="font-title-md text-title-md text-on-surface flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-xl">link</span> Social Profiles
                  </h3>
                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="linkedin" className="font-title-md text-xs text-on-surface-variant flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-primary text-lg">link</span> LinkedIn URL
                      </Label>
                      <Input
                        id="linkedin"
                        value={socials.linkedin}
                        onChange={(e) => setSocials({ ...socials, linkedin: e.target.value })}
                        className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                        placeholder="https://linkedin.com/in/username"
                      />
                    </div>
                    <div>
                      <Label htmlFor="instagram" className="font-title-md text-xs text-on-surface-variant flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-primary text-lg">photo_camera</span> Instagram Username
                      </Label>
                      <Input
                        id="instagram"
                        value={socials.instagram}
                        onChange={(e) => setSocials({ ...socials, instagram: e.target.value })}
                        className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                        placeholder="@username"
                      />
                    </div>
                    <div>
                      <Label htmlFor="portfolio" className="font-title-md text-xs text-on-surface-variant flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-primary text-lg">language</span> Portfolio Website
                      </Label>
                      <Input
                        id="portfolio"
                        value={socials.portfolio}
                        onChange={(e) => setSocials({ ...socials, portfolio: e.target.value })}
                        className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                        placeholder="https://mywebsite.com"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-12 px-6 bg-primary text-on-primary hover:bg-primary/95 transition-colors rounded-xl font-title-md text-sm flex items-center justify-center gap-2 shadow-sm shadow-primary/10"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="material-symbols-outlined text-lg">save</span>} Save Changes
                  </button>
                </div>
              </form>
            </div>
          </TabsContent>

          {/* Preferences Content */}
          <TabsContent value="prefs">
            <div className="bg-surface-container-lowest rounded-3xl p-8 border border-outline-variant/15 shadow-[0_4px_40px_rgba(0,0,0,0.03)] mt-6">
              <form onSubmit={handleSavePreferences} className="space-y-6">
                {/* Accommodation Intent (Student Category) */}
                <div className="bg-surface-container-high/40 rounded-2xl p-5 border border-outline-variant/15 space-y-3">
                  <div>
                    <Label className="font-title-md text-xs text-on-surface-variant font-bold uppercase tracking-wider block">
                      Accommodation Intent
                    </Label>
                    <p className="text-xs text-on-surface-variant/80 mt-0.5">
                      Select your campus housing category. You can select either or both options.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    {/* Option 1: Roommate Seeker */}
                    <div
                      onClick={() => toggleIntent("roommate")}
                      className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer select-none ${
                        accommodationIntent.includes("roommate")
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-xs"
                          : "border-outline-variant/20 bg-surface-bright hover:bg-surface-container text-on-surface"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                          accommodationIntent.includes("roommate")
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-outline-variant bg-surface"
                        }`}
                      >
                        {accommodationIntent.includes("roommate") && (
                          <span className="material-symbols-outlined text-[13px]">check</span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-on-surface">I need a roommate</span>
                          <span className="text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded-full bg-primary/10 text-primary">
                            Roommate Seeker
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant/80 leading-relaxed">
                          Have a room/accommodation and looking for a roommate to share expenses.
                        </p>
                      </div>
                    </div>

                    {/* Option 2: Room / Hostel Seeker */}
                    <div
                      onClick={() => toggleIntent("room")}
                      className={`p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer select-none ${
                        accommodationIntent.includes("room")
                          ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-xs"
                          : "border-outline-variant/20 bg-surface-bright hover:bg-surface-container text-on-surface"
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                          accommodationIntent.includes("room")
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-outline-variant bg-surface"
                        }`}
                      >
                        {accommodationIntent.includes("room") && (
                          <span className="material-symbols-outlined text-[13px]">check</span>
                        )}
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-xs text-on-surface">I need a room or hostel</span>
                          <span className="text-[9px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">
                            Room / Hostel Seeker
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant/80 leading-relaxed">
                          Looking for accommodation such as a rented room, flat, PG, or hostel.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <Label htmlFor="budget" className="font-title-md text-xs text-on-surface-variant">Monthly Budget Range</Label>
                    <Input
                      id="budget"
                      value={prefs.budgetRange}
                      onChange={(e) => setPrefs({ ...prefs, budgetRange: e.target.value })}
                      placeholder="e.g. $400 - $600"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="location" className="font-title-md text-xs text-on-surface-variant">Preferred Location</Label>
                    <Input
                      id="location"
                      value={prefs.preferredLocation}
                      onChange={(e) => setPrefs({ ...prefs, preferredLocation: e.target.value })}
                      placeholder="e.g. Downtown, Near Campus"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="movein" className="font-title-md text-xs text-on-surface-variant">Target Move-in Date</Label>
                    <Input
                      id="movein"
                      value={prefs.moveInDate}
                      onChange={(e) => setPrefs({ ...prefs, moveInDate: e.target.value })}
                      placeholder="e.g. Fall 2026, Aug 1st"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="roomType" className="font-title-md text-xs text-on-surface-variant">Preferred Room Type</Label>
                    <select
                      id="roomType"
                      value={prefs.preferredRoomType}
                      onChange={(e) => setPrefs({ ...prefs, preferredRoomType: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Any Room Type</option>
                      <option value="Single Private Room">Single Private Room</option>
                      <option value="Shared Double Room">Shared Double Room</option>
                      <option value="Shared Triple Room">Shared Triple Room</option>
                      <option value="Entire Apartment / Flat">Entire Apartment / Flat</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="roommateGender" className="font-title-md text-xs text-on-surface-variant">Roommate Gender Preference</Label>
                    <select
                      id="roommateGender"
                      value={prefs.preferredRoommateGender}
                      onChange={(e) => setPrefs({ ...prefs, preferredRoommateGender: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">No Preference / Any</option>
                      <option value="Same Gender Only">Same Gender Only</option>
                      <option value="Male Only">Male Only</option>
                      <option value="Female Only">Female Only</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="foodPref" className="font-title-md text-xs text-on-surface-variant">Diet / Food Preference</Label>
                    <select
                      id="foodPref"
                      value={prefs.foodPreference}
                      onChange={(e) => setPrefs({ ...prefs, foodPreference: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">No Preference</option>
                      <option value="Vegetarian Only">Vegetarian Only</option>
                      <option value="Vegan Only">Vegan Only</option>
                      <option value="Non-Vegetarian Friendly">Non-Vegetarian Friendly</option>
                      <option value="Halal">Halal</option>
                      <option value="Kosher">Kosher</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="cleanliness" className="font-title-md text-xs text-on-surface-variant">Cleanliness Level</Label>
                    <select
                      id="cleanliness"
                      value={prefs.cleanlinessLevel}
                      onChange={(e) => setPrefs({ ...prefs, cleanlinessLevel: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select option</option>
                      <option value="Very Clean">Very Clean</option>
                      <option value="Moderate">Moderate</option>
                      <option value="Relaxed">Relaxed</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="sleep" className="font-title-md text-xs text-on-surface-variant">Sleep Schedule</Label>
                    <select
                      id="sleep"
                      value={prefs.sleepSchedule}
                      onChange={(e) => setPrefs({ ...prefs, sleepSchedule: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select option</option>
                      <option value="Early Bird">Early Bird</option>
                      <option value="Night Owl">Night Owl</option>
                      <option value="Flexible">Flexible</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="study" className="font-title-md text-xs text-on-surface-variant">Study Habits</Label>
                    <select
                      id="study"
                      value={prefs.studyHabits}
                      onChange={(e) => setPrefs({ ...prefs, studyHabits: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select option</option>
                      <option value="Quiet">Quiet</option>
                      <option value="Group Study">Group Study</option>
                      <option value="Flexible">Flexible</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="smoking" className="font-title-md text-xs text-on-surface-variant">Smoking Preference</Label>
                    <select
                      id="smoking"
                      value={prefs.smokingPreference}
                      onChange={(e) => setPrefs({ ...prefs, smokingPreference: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select option</option>
                      <option value="Non-smoker">Non-smoker</option>
                      <option value="Social Smoker">Social Smoker</option>
                      <option value="Regular Smoker">Regular Smoker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="drinking" className="font-title-md text-xs text-on-surface-variant">Drinking Preference</Label>
                    <select
                      id="drinking"
                      value={prefs.drinkingPreference}
                      onChange={(e) => setPrefs({ ...prefs, drinkingPreference: e.target.value })}
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors w-full text-sm font-medium"
                    >
                      <option value="">Select option</option>
                      <option value="Non-drinker">Non-drinker</option>
                      <option value="Social Drinker">Social Drinker</option>
                      <option value="Regular Drinker">Regular Drinker</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="guests" className="font-title-md text-xs text-on-surface-variant">Guest Policy</Label>
                    <Input
                      id="guests"
                      value={prefs.guestPolicy}
                      onChange={(e) => setPrefs({ ...prefs, guestPolicy: e.target.value })}
                      placeholder="e.g. No overnight guests, Weekends only"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                  <div>
                    <Label htmlFor="pets" className="font-title-md text-xs text-on-surface-variant">Pets Preference</Label>
                    <Input
                      id="pets"
                      value={prefs.petsPreference}
                      onChange={(e) => setPrefs({ ...prefs, petsPreference: e.target.value })}
                      placeholder="e.g. Cats okay, No dogs"
                      className="mt-1.5 h-12 px-4 rounded-xl border border-outline-variant/30 bg-surface-bright focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-colors"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="h-12 px-6 bg-primary text-on-primary hover:bg-primary/95 transition-colors rounded-xl font-title-md text-sm flex items-center justify-center gap-2 shadow-sm shadow-primary/10"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="material-symbols-outlined text-lg">save</span>} Save Preferences
                  </button>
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
