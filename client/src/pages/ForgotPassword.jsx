import { useState } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useNavigate } from "react-router-dom";
import { Mail, Lock, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth, isFirebaseConfigured } from "@/config/firebase";

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

const ForgotPassword = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [sent, setSent] = useState(false);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSendResetEmail = async (e) => {
    e.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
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
      await sendPasswordResetEmail(auth, normalizedEmail);
      setEmail(normalizedEmail);
      setSent(true);
      toast({
        title: "Password reset email sent!",
        description: "Please check your inbox (and spam folder) for the reset link.",
      });
    } catch (error) {
      const msg =
        error?.code === "auth/user-not-found"
          ? "No account found with this email address."
          : error?.code === "auth/invalid-email"
          ? "Please enter a valid email address."
          : error?.message || "Failed to send password reset email.";
      toast({
        title: "Failed to send reset email",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Left side form */}
      <div className="w-full lg:w-1/2 flex flex-col justify-center px-8 sm:px-16 lg:px-24 xl:px-32 relative">
        <button
          onClick={() => navigate("/login")}
          className="absolute top-8 left-8 flex items-center gap-2 text-muted-foreground hover:text-foreground text-sm transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to login
        </button>

        <div className="max-w-md w-full mx-auto">
          {/* Logo */}
          <div className="flex items-center gap-2 mb-8">
            <div className="w-8 h-8 rounded-lg overflow-hidden">
              <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-cover" />
            </div>
            <span className="font-display text-xl font-bold">ClgJone</span>
          </div>

          <h1 className="font-display text-3xl font-bold mb-2">
            {sent ? "Check Your Email" : "Reset Password"}
          </h1>
          <p className="text-muted-foreground mb-8">
            {sent
              ? `We've sent a password reset link to ${email}. Follow the link in your email to choose a new password.`
              : "Enter your registered email address and we'll send you a password reset link."}
          </p>

          {!sent ? (
            <form onSubmit={handleSendResetEmail} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="name@college.edu"
                    className="pl-10"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setEmail((prev) => prev.trim())}
                    disabled={loading}
                    required
                  />
                </div>
              </div>
              <Button
                type="submit"
                className="w-full bg-gradient-primary text-primary-foreground font-semibold animate-button-hover"
                disabled={loading}
              >
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Send Reset Link
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>Reset link sent to {email}.</span>
              </div>
              <Button
                type="button"
                onClick={() => navigate("/login")}
                className="w-full bg-gradient-primary text-primary-foreground font-semibold animate-button-hover"
              >
                Back to Sign In
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Right side background visual */}
      <div className="hidden lg:flex w-1/2 bg-gradient-to-br from-primary/20 via-background to-secondary/10 items-center justify-center p-12 border-l border-border relative overflow-hidden">
        <div className="absolute inset-0 bg-grid-white/20 [mask-image:linear-gradient(0deg,white,rgba(255,255,255,0.6))]" />
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8 }}
          className="max-w-md text-center z-10"
        >
          <div className="w-20 h-20 rounded-3xl bg-gradient-primary flex items-center justify-center mx-auto mb-6 shadow-lg shadow-primary/20">
            <Lock className="w-10 h-10 text-primary-foreground" />
          </div>
          <h2 className="font-display text-3xl font-bold mb-4">Secure Password Recovery</h2>
          <p className="text-muted-foreground leading-relaxed">
            Ensure your account stays protected. Enter your credentials to recover your account in seconds.
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default ForgotPassword;
