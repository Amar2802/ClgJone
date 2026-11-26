import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { Mail, Lock, ArrowLeft, ShieldCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { api } from "@/services/api";
import { useAuth } from "@/context/AuthContext";
import { FirebaseGoogleButton, describeAuthError } from "@/components/FirebaseGoogleButton";

const Login = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, signIn, signInWithEmail, signInWithGoogle, loading: authLoading } = useAuth();

  const goAfterLogin = (profile) => {
    toast({ title: "Welcome back!" });
    navigate(profile?.profileCompleted ? "/dashboard" : "/profile-setup");
  };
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
    if (!email || !password) {
      toast({
        title: "Please fill in all fields",
        variant: "destructive",
      });
      return;
    }
    setLoading(true);
    try {
      // 1. Firebase Auth - the same email/password account as the mobile app
      const profile = await signInWithEmail(email.trim(), password);
      if (!profile) throw new Error("Could not load your profile. Please try again.");
      goAfterLogin(profile);
    } catch (firebaseError) {
      const code = firebaseError?.code || "";
      const maybeOldWebAccount =
        code === "auth/user-not-found" ||
        code === "auth/invalid-credential" ||
        code === "auth/invalid-login-credentials";
      if (!maybeOldWebAccount) {
        toast({ title: describeAuthError(firebaseError, "Login failed"), variant: "destructive" });
        setLoading(false);
        return;
      }
      // 2. Older website-only accounts (password stored by the website server)
      try {
        const data = await api.post("/api/auth/login", { email, password });
        signIn(data.token, data);
        goAfterLogin(data);
      } catch {
        toast({ title: describeAuthError(firebaseError, "Invalid credentials"), variant: "destructive" });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    try {
      const profile = await signInWithGoogle();
      if (!profile) throw new Error("Could not load your profile. Please try again.");
      goAfterLogin(profile);
    } catch (error) {
      const message = describeAuthError(error, "Google login failed");
      if (message) toast({ title: message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (authLoading && localStorage.getItem("token")) {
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
            <FirebaseGoogleButton onClick={handleGoogleLogin} loading={loading} label="Sign in with Google" />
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
                  type="email"
                  placeholder="student@university.edu"
                  className="pl-10 h-11 bg-[#FAF7F2] border-[#DED7CC] rounded-xl text-xs text-[#242424]"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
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
                  type="password"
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