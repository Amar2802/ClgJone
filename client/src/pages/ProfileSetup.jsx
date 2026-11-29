import { useState, useEffect } from "react";
import { CollegeSearch } from "@/components/CollegeSearch";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { ArrowRight, ArrowLeft, Check, GraduationCap, Moon, Droplets, BookOpen, Wine, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/useToast";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";

const steps = ["Basic Info", "Housing Intent", "Preferences", "Lifestyle"];

const preferences = [
  {
    label: "Sleep Schedule",
    field: "sleep_schedule",
    icon: Moon,
    options: ["Early Bird", "Night Owl", "Flexible"],
  },
  {
    label: "Cleanliness",
    field: "cleanliness",
    icon: Droplets,
    options: ["Very Clean", "Moderate", "Relaxed"],
  },
  {
    label: "Study Habits",
    field: "study_habits",
    icon: BookOpen,
    options: ["Library Lover", "Room Studier", "Cafe Goer"],
  },
  {
    label: "Smoking/Drinking",
    field: "smoking_drinking",
    icon: Wine,
    options: ["Neither", "Social Only", "Regular"],
  },
];

const ProfileSetup = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, updateUser, loading: authLoading } = useAuth();
  const [step, setStep] = useState(0);
  const [info, setInfo] = useState({
    userType: "Student",
    gender: "",
    college: "",
    course: "",
    year: "",
    targetCity: "",
    coachingOrCompany: "",
    flatType: "",
  });
  const [accommodationIntent, setAccommodationIntent] = useState([]);
  const [prefs, setPrefs] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate("/login", { replace: true });
      } else if (user.profileCompleted) {
        navigate("/dashboard", { replace: true });
      }
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user) {
      setInfo({
        userType: user.userType || "Student",
        gender: user.gender || user.profile?.gender || "",
        college: user.profile?.college || "",
        course: user.profile?.course || "",
        year: user.profile?.year || "",
        targetCity: user.profile?.targetCity || "",
        coachingOrCompany: user.profile?.coachingOrCompany || "",
        flatType: user.profile?.flatType || "",
      });
      setAccommodationIntent(user.accommodationIntent || []);
      setPrefs({
        sleep_schedule: user.preferences?.sleepSchedule || user.profile?.sleep_schedule || "",
        cleanliness: user.preferences?.cleanlinessLevel || user.profile?.cleanliness || "",
        study_habits: user.preferences?.studyHabits || user.preferences?.studyPreference || user.profile?.study_habits || "",
        smoking_drinking: user.preferences?.smokingPreference || user.profile?.smoking_drinking || "",
      });
    }
  }, [user]);

  const toggleIntent = (intentKey) => {
    setAccommodationIntent((prev) =>
      prev.includes(intentKey)
        ? prev.filter((k) => k !== intentKey)
        : [...prev, intentKey]
    );
  };

  const selectPref = (field, option) => {
    setPrefs(p => ({
      ...p,
      [field]: option,
    }));
  };

  const next = async () => {
    if (step === 0 && info.userType === "Student" && (!info.college || !info.course || !info.year)) {
      toast({
        title: "Please fill in your college details",
        variant: "destructive",
      });
      return;
    }

    if (step < 3) {
      setStep(s => s + 1);
      return;
    }

    setSaving(true);
    try {
      const res = await api.put("/api/profile", {
        userType: info.userType,
        gender: info.gender,
        college: info.college,
        course: info.course,
        year: info.year,
        targetCity: info.targetCity,
        coachingOrCompany: info.coachingOrCompany,
        flatType: info.flatType,
        accommodationIntent,
        preferences: {
          accommodationIntent,
          sleepSchedule: prefs.sleep_schedule || "",
          cleanlinessLevel: prefs.cleanliness || "",
          studyHabits: prefs.study_habits || "",
          smokingPreference: prefs.smoking_drinking || "",
        },
      });

      updateUser(res.user);
      toast({
        title: "Profile complete. Welcome to ClgJone.",
      });
      navigate("/dashboard", { replace: true });
    } catch (error) {
      toast({
        title: error.message || "Error saving profile",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin mb-3" />
        <p className="text-sm font-medium text-[#74706A]">Loading profile...</p>
      </div>
    );
  }

  if (user?.profileCompleted) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-lg"
      >
        <div className="flex items-center gap-2 mb-8">
          <div className="w-8 h-8 rounded-lg overflow-hidden">
            <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-cover" />
          </div>
          <span className="font-display text-xl font-bold">ClgJone</span>
        </div>

        <div className="flex items-center gap-2 mb-8">
          {steps.map((s, i) => (
            <div key={s} className="flex items-center gap-2 flex-1">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-colors ${
                  i <= step
                    ? "bg-gradient-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {i < step ? <Check className="w-4 h-4" /> : i + 1}
              </div>
              <span
                className={`text-sm hidden sm:block ${
                  i <= step ? "text-foreground font-medium" : "text-muted-foreground"
                }`}
              >
                {s}
              </span>
              {i < steps.length - 1 && (
                <div className={`flex-1 h-0.5 ${i < step ? "bg-primary" : "bg-muted"}`} />
              )}
            </div>
          ))}
        </div>

        <div className="bg-card rounded-2xl p-8 shadow-card">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <motion.div
                key="step0"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                <div className="flex items-center gap-3 mb-2">
                  <GraduationCap className="w-6 h-6 text-primary" />
                  <h2 className="font-display text-2xl font-bold">Tell us about yourself</h2>
                </div>
                <div>
                  <Label>I am a...</Label>
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    {[
                      { id: "Student", label: "Student (Default)" },
                      { id: "Aspirant", label: "Aspirant / Prepper" },
                      { id: "Working Professional", label: "Working Professional" },
                      { id: "Relocating", label: "Relocating / Job Seeker" },
                    ].map((type) => (
                      <button
                        key={type.id}
                        type="button"
                        onClick={() => setInfo(f => ({ ...f, userType: type.id }))}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                          info.userType === type.id
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest border border-outline-variant/15"
                        }`}
                      >
                        {type.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Gender</Label>
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    {["Male", "Female", "Non-binary", "Prefer not to say"].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setInfo(f => ({ ...f, gender: g }))}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                          info.gender === g
                            ? "bg-primary text-primary-foreground shadow-sm"
                            : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest border border-outline-variant/15"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>College / University</Label>
                  <CollegeSearch
                    className="mt-1"
                    placeholder="Start typing your college name"
                    value={info.college}
                    onChange={(v) => setInfo((f) => ({ ...f, college: v }))}
                    inputClassName="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div>
                  <Label>Course / Major</Label>
                  <Input
                    className="mt-1"
                    placeholder="e.g. Computer Science"
                    value={info.course}
                    onChange={e => setInfo(f => ({ ...f, course: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Year of Study</Label>
                  <select
                    className="mt-1.5 h-10 px-3 rounded-xl border border-input bg-background text-foreground text-sm w-full font-medium"
                    value={info.year}
                    onChange={e => setInfo(f => ({ ...f, year: e.target.value }))}
                  >
                    <option value="">Select Year</option>
                    <option value="Freshman / 1st Year">Freshman / 1st Year</option>
                    <option value="Sophomore / 2nd Year">Sophomore / 2nd Year</option>
                    <option value="Junior / 3rd Year">Junior / 3rd Year</option>
                    <option value="Senior / 4th Year">Senior / 4th Year</option>
                    <option value="Graduate / Masters">Graduate / Masters</option>
                  </select>
                </div>
              </motion.div>
            )}

            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                <div>
                  <h2 className="font-display text-2xl font-bold">Accommodation Intent</h2>
                  <p className="text-xs text-muted-foreground mt-1">
                    Select your current campus housing needs. You can choose either option or both.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  {/* Option 1: Roommate Seeker */}
                  <div
                    onClick={() => toggleIntent("roommate")}
                    className={`p-4 rounded-2xl border transition-all flex items-start gap-3.5 cursor-pointer select-none ${
                      accommodationIntent.includes("roommate")
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-xs"
                        : "border-outline-variant/20 bg-surface-container-high/60 hover:bg-surface-container-high text-on-surface"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                        accommodationIntent.includes("roommate")
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-muted-foreground/40 bg-background"
                      }`}
                    >
                      {accommodationIntent.includes("roommate") && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">I need a roommate</span>
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                          Roommate Seeker
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        I already have a room or accommodation and want to find a roommate to share rent and living expenses.
                      </p>
                    </div>
                  </div>

                  {/* Option 2: Room / Hostel Seeker */}
                  <div
                    onClick={() => toggleIntent("room")}
                    className={`p-4 rounded-2xl border transition-all flex items-start gap-3.5 cursor-pointer select-none ${
                      accommodationIntent.includes("room")
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-xs"
                        : "border-outline-variant/20 bg-surface-container-high/60 hover:bg-surface-container-high text-on-surface"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                        accommodationIntent.includes("room")
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-muted-foreground/40 bg-background"
                      }`}
                    >
                      {accommodationIntent.includes("room") && <Check className="w-3.5 h-3.5" />}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">I need a room or hostel</span>
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">
                          Room / Hostel Seeker
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        I need accommodation, such as a rented room, flat, PG, or hostel near campus.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <h2 className="font-display text-2xl font-bold">Your Preferences</h2>
                {preferences.slice(0, 2).map(p => (
                  <div key={p.field}>
                    <div className="flex items-center gap-2 mb-3">
                      <p.icon className="w-5 h-5 text-primary" />
                      <Label className="text-base">{p.label}</Label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {p.options.map(o => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => selectPref(p.field, o)}
                          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                            prefs[p.field] === o
                              ? "bg-primary text-primary-foreground shadow-card"
                              : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest border border-outline-variant/15"
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <h2 className="font-display text-2xl font-bold">Lifestyle</h2>
                {preferences.slice(2).map(p => (
                  <div key={p.field}>
                    <div className="flex items-center gap-2 mb-3">
                      <p.icon className="w-5 h-5 text-primary" />
                      <Label className="text-base">{p.label}</Label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {p.options.map(o => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => selectPref(p.field, o)}
                          className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                            prefs[p.field] === o
                              ? "bg-primary text-primary-foreground shadow-card"
                              : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container-highest border border-outline-variant/15"
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex justify-between mt-8">
            <Button type="button" variant="ghost" onClick={() => (step > 0 ? setStep(s => s - 1) : navigate("/"))}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back
            </Button>
            <Button type="button" variant="hero" onClick={next} disabled={saving}>
              {step < 3 ? "Next" : saving ? "Saving..." : "Complete"}{" "}
              <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

export default ProfileSetup;
