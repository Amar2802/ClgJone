import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { Mail, Lock, User, ArrowLeft, Phone, ShieldCheck, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/useToast";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { auth, isFirebaseConfigured, persistenceReady } from "@/config/firebase";

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

const getFirebaseSignupError = (error) => {
  switch (error?.code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Please log in.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    default:
      return error?.message || "Signup failed";
  }
};

const Signup = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, signUp, loading: authLoading } = useAuth();
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!authLoading && user) {
      if (user.profileCompleted) {
        navigate("/dashboard", { replace: true });
      } else {
        navigate("/profile-setup", { replace: true });
      }
    }
  }, [user, authLoading, navigate]);

  const update = (field, value) =>
    setForm((f) => ({
      ...f,
      [field]: value,
    }));

  const handleSignup = async (e) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const normalizedEmail = form.email.trim().toLowerCase();
    const trimmedPhone = form.phone.trim();

    if (!trimmedName || !normalizedEmail || !form.password) {
      toast({
        title: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      toast({
        title: "Please enter a valid email address",
        variant: "destructive",
      });
      return;
    }
    if (form.password.length < 6) {
      toast({
        title: "Password must be at least 6 characters",
        variant: "destructive",
      });
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      toast({
        title: "Authentication service is not configured",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      await persistenceReady;
      const credential = await createUserWithEmailAndPassword(auth, normalizedEmail, form.password);
      if (trimmedName) {
        await updateProfile(credential.user, { displayName: trimmedName });
      }
      const idToken = await credential.user.getIdToken();
      localStorage.setItem("token", idToken);
      const data = await api.post("/api/auth/session", {
        name: trimmedName,
        phone: trimmedPhone,
      });
      signUp(idToken, data);
      toast({
        title: "Account created! Let's set up your profile.",
      });
      navigate("/profile-setup");
    } catch (error) {
      toast({
        title: getFirebaseSignupError(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuthSuccess = async (idToken, firebaseUser) => {
    setLoading(true);
    try {
      localStorage.setItem("token", idToken);
      const data = await api.post("/api/auth/session", {
        name: firebaseUser?.displayName || "",
        photoURL: firebaseUser?.photoURL || "",
      });
      signUp(idToken, data);
      toast({
        title: "Welcome to ClgJone! Let's set up your profile.",
      });
      if (!data.profileCompleted) {
        navigate("/profile-setup");
      } else {
        navigate("/dashboard");
      }
    } catch (error) {
      toast({
        title: error.message || "Google signup failed",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  if (authLoading && (localStorage.getItem("token") || localStorage.getItem("user"))) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center p-4">
        <div className="w-8 h-8 border-4 border-[#C65D3A] border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm font-medium text-[#74706A]">Checking session...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424] flex">
      {/* Left Editorial Visual Section */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#26364A] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-white p-1 shadow-xs border border-white/20">
            <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-contain" />
          </div>
          <div>
            <span className="font-display text-xl font-bold tracking-tight block leading-none">ClgJone</span>
            <span className="text-[10px] uppercase font-semibold text-[#D6A84F] tracking-wider">
              Campus Community
            </span>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-[#D6A84F]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Join 15,000+ Students</span>
          </div>
          <h2 className="font-display text-4xl font-bold leading-tight text-white">
            Find your people. <br />
            Find your place.
          </h2>
          <div className="space-y-3 text-sm text-gray-300">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#66856A]" />
              <span>Match with compatible roommates on your budget</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#66856A]" />
              <span>Join active student clubs & coding societies</span>
            </div>
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#66856A]" />
              <span>Campus verified profiles with zero brokers</span>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-gray-400">
          © 2026 ClgJone. Connect. Discover. Belong.
        </div>
      </div>

      {/* Right Form Section */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md bg-white rounded-2xl border border-[#DED7CC] p-7 sm:p-8 shadow-card"
        >
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2 text-[#74706A] hover:text-[#26364A] mb-6 text-xs transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to home
          </button>

          <div className="flex items-center gap-2 mb-6 lg:hidden">
            <div className="w-8 h-8 rounded-xl overflow-hidden border border-[#DED7CC] bg-white p-1">
              <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-contain" />
            </div>
            <span className="font-display text-lg font-bold text-[#26364A]">ClgJone</span>
          </div>

          <h1 className="font-display text-2xl font-bold text-[#26364A] mb-1">Create student account</h1>
          <p className="text-xs text-[#74706A] mb-6">Join your campus network to discover roommates and clubs</p>

          <div className="w-full mb-5 flex justify-center">
            <GoogleAuthButton
              onSuccess={handleGoogleAuthSuccess}
              onError={(message) => {
                toast({
                  title: message || "Google signup failed",
                  variant: "destructive",
                });
              }}
              text="signup_with"
              disabled={loading}
            />
          </div>

          <div className="flex items-center gap-4 mb-5">
            <div className="flex-1 h-px bg-[#DED7CC]" />
            <span className="text-xs text-[#74706A]">or continue with email</span>
            <div className="flex-1 h-px bg-[#DED7CC]" />
          </div>

          <form onSubmit={handleSignup} className="space-y-3.5">
            <div>
              <Label htmlFor="name" className="text-xs font-semibold text-[#26364A]">
                Full Name *
              </Label>
              <div className="relative mt-1">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                <Input
                  id="name"
                  placeholder="e.g. Aarav Sharma"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="email" className="text-xs font-semibold text-[#26364A]">
                Student Email *
              </Label>
              <div className="relative mt-1">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="you@student.edu"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  onBlur={() => update("email", form.email.trim())}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="phone" className="text-xs font-semibold text-[#26364A]">
                Phone Number
              </Label>
              <div className="relative mt-1">
                <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                <Input
                  id="phone"
                  type="tel"
                  placeholder="+91 98765 43210"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="password" className="text-xs font-semibold text-[#26364A]">
                Password *
              </Label>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="•••••••• (min. 6 characters)"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                />
              </div>
            </div>

            <Button
              variant="hero"
              size="lg"
              type="submit"
              className="w-full bg-[#C65D3A] hover:bg-[#A94A2D] text-white text-xs h-11 font-semibold rounded-xl shadow-xs"
              disabled={loading}
            >
              {loading ? "Creating account..." : "Create Account"}
            </Button>
          </form>

          <p className="text-center text-xs text-[#74706A] mt-5">
            Already have an account?{" "}
            <button
              onClick={() => navigate("/login")}
              className="text-[#C65D3A] font-semibold hover:underline"
            >
              Sign In
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Signup;
