import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { Mail, Lock, ArrowLeft, ShieldCheck } from "lucide-react";
import { useToast } from "@/hooks/useToast";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, isFirebaseConfigured, persistenceReady } from "@/config/firebase";

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

const getFirebaseAuthError = (error) => {
  switch (error?.code) {
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Invalid email or password.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/too-many-requests":
      return "Too many failed attempts. Please try again later.";
    default:
      return error?.message || "Invalid credentials";
  }
};

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, signIn, loading: authLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  const handleLogin = async (e) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      toast({
        title: "Please fill in all fields",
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
      const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
      const idToken = await credential.user.getIdToken();
      localStorage.setItem("token", idToken);
      const data = await api.post("/api/auth/session", {
        name: credential.user.displayName || "",
        photoURL: credential.user.photoURL || "",
      });
      signIn(idToken, data);
      toast({
        title: "Welcome back!",
      });
      if (!data.profileCompleted) {
        navigate("/profile-setup");
      } else {
        navigate("/dashboard");
      }
    } catch (error) {
      toast({
        title: getFirebaseAuthError(error),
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
      signIn(idToken, data);
      toast({
        title: "Welcome back!",
      });
      if (!data.profileCompleted) {
        navigate("/profile-setup");
      } else {
        navigate("/dashboard");
      }
    } catch (error) {
      toast({
        title: error.message || "Google login failed",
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
              Student Platform
            </span>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-[#D6A84F]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Trusted Student Network</span>
          </div>
          <h2 className="font-display text-4xl font-bold leading-tight text-white">
            Find your people. <br />
            Find your place.
          </h2>
          <p className="text-gray-300 text-sm leading-relaxed">
            Welcome back to ClgJone. Log in to check your roommate connection requests, read unread campus hub messages, and connect with your college peers.
          </p>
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

          <h1 className="font-display text-2xl font-bold text-[#26364A] mb-1">Sign in to your account</h1>
          <p className="text-xs text-[#74706A] mb-6">Enter your student credentials to continue</p>

          <div className="w-full mb-5 flex justify-center">
            <GoogleAuthButton
              onSuccess={handleGoogleAuthSuccess}
              onError={(message) => {
                toast({
                  title: message || "Google login failed",
                  variant: "destructive",
                });
              }}
              text="signin_with"
              disabled={loading}
            />
          </div>

          <div className="flex items-center gap-4 mb-5">
            <div className="flex-1 h-px bg-[#DED7CC]" />
            <span className="text-xs text-[#74706A]">or continue with email</span>
            <div className="flex-1 h-px bg-[#DED7CC]" />
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <Label htmlFor="email" className="text-xs font-semibold text-[#26364A]">
                Student Email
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
                  placeholder="student@university.edu"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onBlur={() => setEmail((prev) => prev.trim())}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-semibold text-[#26364A]">
                  Password
                </Label>
                <button
                  type="button"
                  onClick={() => navigate("/forgot-password")}
                  className="text-xs text-[#C65D3A] font-semibold hover:underline"
                >
                  Forgot Password?
                </button>
              </div>
              <div className="relative mt-1">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#74706A]" />
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>

          <p className="text-center text-xs text-[#74706A] mt-6">
            Don't have an account?{" "}
            <button
              onClick={() => navigate("/signup")}
              className="text-[#C65D3A] font-semibold hover:underline"
            >
              Sign up
            </button>
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;