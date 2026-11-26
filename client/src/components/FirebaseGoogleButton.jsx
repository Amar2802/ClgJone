import { Loader2 } from "lucide-react";

// "Continue with Google" through Firebase Auth (popup) - the same sign-in the
// mobile app uses, so a phone account opens with all its data on the website.
export const FirebaseGoogleButton = ({ onClick, loading = false, label = "Continue with Google" }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={loading}
    className="w-full max-w-[350px] h-11 flex items-center justify-center gap-3 rounded-md border border-[#DED7CC] bg-white text-sm font-medium text-[#242424] hover:bg-[#FAF7F2] disabled:opacity-60 transition-colors"
  >
    {loading ? (
      <Loader2 className="w-4 h-4 animate-spin" />
    ) : (
      <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
    )}
    <span>{label}</span>
  </button>
);

// Friendly text for the Firebase Auth errors people actually hit
export const describeAuthError = (error, fallback) => {
  const code = error?.code || "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  if (code === "auth/popup-blocked") return "Your browser blocked the Google pop-up. Allow pop-ups for this site and try again.";
  if (code === "auth/unauthorized-domain") return "This website address isn't allowed in Firebase yet (Authentication → Settings → Authorized domains).";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-login-credentials")
    return "Wrong email or password.";
  if (code === "auth/too-many-requests") return "Too many attempts. Please wait a moment and try again.";
  if (code === "auth/account-exists-with-different-credential")
    return "This email already uses another sign-in method. Use the method you used on the phone app.";
  return error?.message || fallback;
};
