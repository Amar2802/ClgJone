import { useState, useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate, Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import {
  Home,
  Compass,
  Users,
  MessageCircle,
  User,
  Bell,
  ShieldCheck,
  LogOut,
  Settings,
  ChevronDown,
  Sparkles,
  Menu,
  X,
  HelpCircle,
  Loader2,
} from "lucide-react";
import { StudentVerificationModal } from "@/components/StudentVerificationModal";
import { AiAssistant } from "@/components/AiAssistant";
import { HelpModal } from "@/components/HelpModal";

// Top Global Navbar Items (5 core product areas)
const globalNavItems = [
  { label: "Home", path: "/dashboard", icon: Home },
  { label: "Discover", path: "/discover", icon: Compass },
  { label: "Roommates", path: "/roommates", icon: Users },
  { label: "Communities", path: "/communities", icon: Sparkles },
  { label: "Messages", path: "/chat", icon: MessageCircle },
];

// Mobile Bottom Navigation Items (5 key destinations)
const mobileBottomItems = [
  { label: "Home", path: "/dashboard", icon: Home },
  { label: "Discover", path: "/discover", icon: Compass },
  { label: "Roommates", path: "/roommates", icon: Users },
  { label: "Messages", path: "/chat", icon: MessageCircle },
  { label: "Profile", path: "/profile", icon: User },
];

const isItemActive = (pathname, path) => {
  if (path === "/dashboard") return pathname === "/dashboard";
  if (path === "/profile") return pathname === "/profile" || pathname === "/edit-profile";
  return pathname.startsWith(path);
};

const AppShell = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, signOut, loading: authLoading } = useAuth();

  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const userMenuRef = useRef(null);

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        navigate("/login", { replace: true });
      } else if (!user.profileCompleted) {
        navigate("/profile-setup", { replace: true });
      }
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (!user) return;
    api.get("/api/notifications")
      .then((data) => setUnreadNotifications(data?.unreadCount || 0))
      .catch(() => {});
  }, [user, location.pathname]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileDrawerOpen(false);
  }, [location.pathname]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center p-4">
        <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin mb-3" />
        <p className="text-sm font-medium text-[#74706A]">Loading profile...</p>
      </div>
    );
  }

  if (!user || !user.profileCompleted) {
    return null;
  }

  const isVerified = user?.verificationStatus === "verified";
  const firstName = user?.name?.split(" ")[0] || "Student";

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424] flex flex-col font-sans antialiased selection:bg-[#C65D3A]/20">
      {/* ==================================================
          TOP GLOBAL NAVBAR (Height: 64-68px, Sticky)
         ================================================== */}
      <header className="sticky top-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-b border-[#DED7CC] shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 md:h-[68px] flex items-center justify-between gap-4">
          {/* Left: Hamburger (mobile) + Brand Logo & Subtitle */}
          <div className="flex items-center gap-3 md:gap-6">
            {/* Mobile Menu Hamburger */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
              className="lg:hidden p-2 -ml-1 text-[#26364A] hover:bg-[#F1EAE0] rounded-xl transition-colors"
              aria-label="Toggle navigation menu"
            >
              {mobileDrawerOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>

            <Link to="/dashboard" className="flex items-center gap-2.5 group">
              <div className="w-9 h-9 rounded-xl overflow-hidden shadow-xs border border-[#DED7CC] bg-white flex items-center justify-center p-1 group-hover:border-[#26364A]/30 transition-colors">
                <img
                  src="/Logo.png"
                  alt="ClgJone"
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              </div>
              <div className="flex flex-col">
                <span className="font-display font-bold text-lg leading-tight text-[#26364A] tracking-tight">
                  ClgJone
                </span>
                <span className="text-[10px] font-semibold text-[#74706A] tracking-wider uppercase">
                  STUDENT COMMUNITY
                </span>
              </div>
            </Link>
          </div>

          {/* Center: Global Navigation Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-1.5" aria-label="Global Navigation">
            {globalNavItems.map((item) => {
              const active = isItemActive(location.pathname, item.path);
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                    active
                      ? "text-[#C65D3A] bg-[#C65D3A]/10 font-semibold"
                      : "text-[#26364A] hover:text-[#C65D3A] hover:bg-[#F1EAE0]"
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? "text-[#C65D3A]" : "text-[#74706A]"}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right: Verify Student ID + Notifications + User Avatar */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Verify Student ID CTA (Secondary Highlighted Button) */}
            {isVerified ? (
              <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#66856A]/10 border border-[#66856A]/25 rounded-lg text-xs font-semibold text-[#66856A]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#66856A]" />
                <span>Verified Student</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowVerifyModal(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#D6A84F]/15 hover:bg-[#D6A84F]/25 border border-[#D6A84F]/30 rounded-lg text-xs font-semibold text-[#8C6B1C] transition-colors shadow-2xs"
                title="Verify student identity"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#D6A84F]" />
                <span>✓ Verify Student ID</span>
              </button>
            )}

            {/* Notification Bell */}
            <button
              type="button"
              onClick={() => navigate("/dashboard?tab=notifications")}
              className="relative p-2 rounded-xl text-[#26364A] hover:bg-[#F1EAE0] transition-colors"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-[#C65D3A] text-white text-[10px] font-bold rounded-full flex items-center justify-center shadow-xs">
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              )}
            </button>

            {/* User Profile Menu */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-2 p-1.5 pl-2 rounded-xl hover:bg-[#F1EAE0] border border-transparent hover:border-[#DED7CC] transition-all"
                aria-expanded={userDropdownOpen}
                aria-haspopup="true"
                aria-label="User account menu"
              >
                {user?.profileImage ? (
                  <img
                    src={user.profileImage}
                    alt={user.name}
                    className="w-8 h-8 rounded-full object-cover border border-[#DED7CC]"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#26364A] text-white font-semibold text-xs flex items-center justify-center shadow-2xs">
                    {user?.name?.[0]?.toUpperCase() || "A"}
                  </div>
                )}
                <span className="hidden md:inline font-medium text-sm text-[#26364A] max-w-[110px] truncate">
                  {firstName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#74706A]" />
              </button>

              {/* Clean User Dropdown Menu */}
              {userDropdownOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-elevated border border-[#DED7CC] py-1.5 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-3.5 py-2.5 border-b border-[#DED7CC]/70">
                    <p className="font-semibold text-sm text-[#26364A] truncate">{user?.name || "Student"}</p>
                    <p className="text-xs text-[#74706A] truncate">{user?.email}</p>
                    {user?.profile?.college && (
                      <p className="text-[11px] text-[#C65D3A] font-medium truncate mt-0.5">
                        {user.profile.college}
                      </p>
                    )}
                  </div>

                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        navigate("/profile");
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-[#26364A] hover:bg-[#FAF7F2] transition-colors"
                    >
                      <User className="w-4 h-4 text-[#74706A]" />
                      <span>Profile</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        navigate("/account-settings");
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-[#26364A] hover:bg-[#FAF7F2] transition-colors"
                    >
                      <Settings className="w-4 h-4 text-[#74706A]" />
                      <span>Settings</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        setShowHelpModal(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-[#26364A] hover:bg-[#FAF7F2] transition-colors"
                    >
                      <HelpCircle className="w-4 h-4 text-[#74706A]" />
                      <span>Help & Support</span>
                    </button>
                  </div>

                  <div className="pt-1 border-t border-[#DED7CC]/70">
                    <button
                      type="button"
                      onClick={() => {
                        setUserDropdownOpen(false);
                        signOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs sm:text-sm text-[#B94A48] hover:bg-[#B94A48]/10 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ==================================================
          MOBILE SLIDE-OUT DRAWER
         ================================================== */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileDrawerOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-72 max-w-[80vw] bg-[#FAF7F2] h-full shadow-2xl flex flex-col p-5 overflow-y-auto border-r border-[#DED7CC] z-10 animate-in slide-in-from-left duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[#DED7CC]">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-lg text-[#26364A]">ClgJone</span>
                <span className="text-[10px] font-semibold text-[#74706A] uppercase tracking-wider">
                  Menu
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-[#74706A] hover:bg-[#F1EAE0]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation links */}
            <div className="py-4 space-y-1">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#74706A]">
                Navigation
              </div>
              {globalNavItems.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(location.pathname, item.path);
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      navigate(item.path);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      active
                        ? "bg-[#C65D3A]/10 text-[#C65D3A] font-semibold"
                        : "text-[#26364A] hover:bg-[#F1EAE0]"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Dashboard Sections if on Dashboard or quick access */}
            <div className="py-3 border-t border-[#DED7CC] space-y-1">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#74706A]">
                Dashboard Tabs
              </div>
              {[
                { label: "Overview", tab: "overview" },
                { label: "Roommates", tab: "roommates" },
                { label: "Connections", tab: "connections" },
                { label: "Events", tab: "events" },
                { label: "Chats", tab: "chats" },
                { label: "Notifications", tab: "notifications" },
                { label: "Profile", tab: "profile" },
              ].map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    navigate(`/dashboard?tab=${item.tab}`);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs sm:text-sm text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#DED7CC]" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>

            {/* Bottom Actions in Drawer */}
            <div className="mt-auto pt-4 border-t border-[#DED7CC] space-y-2">
              {!isVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setShowVerifyModal(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[#D6A84F]/15 text-[#8C6B1C] border border-[#D6A84F]/30"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify Student ID</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  signOut();
                }}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#B94A48] hover:bg-[#B94A48]/10"
              >
                <LogOut className="w-4 h-4" />
                <span>Log Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================
          MAIN PAGE CONTENT (Outlet)
         ================================================== */}
      <main className="flex-1 pb-20 lg:pb-8">
        <Outlet />
      </main>

      {/* ==================================================
          MOBILE BOTTOM NAVIGATION (5 Essential Destinations)
         ================================================== */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF7F2]/95 backdrop-blur-md border-t border-[#DED7CC] px-2 py-1 shadow-md"
        aria-label="Mobile Navigation"
      >
        <div className="flex items-center justify-around">
          {mobileBottomItems.map((item) => {
            const active = isItemActive(location.pathname, item.path);
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => navigate(item.path)}
                className={`flex flex-col items-center justify-center min-h-[44px] py-1 px-3 rounded-xl transition-colors ${
                  active ? "text-[#C65D3A]" : "text-[#74706A] hover:text-[#26364A]"
                }`}
                aria-current={active ? "page" : undefined}
              >
                <Icon className={`w-5 h-5 ${active ? "text-[#C65D3A]" : "text-[#74706A]"}`} />
                <span className={`text-[11px] mt-0.5 ${active ? "font-semibold text-[#C65D3A]" : "font-normal"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Student ID Verification Modal */}
      <StudentVerificationModal
        isOpen={showVerifyModal}
        onClose={() => setShowVerifyModal(false)}
      />

      {/* Help & Support Modal */}
      <HelpModal
        isOpen={showHelpModal}
        onClose={() => setShowHelpModal(false)}
      />

      {/* Floating AI Campus Assistant */}
      <AiAssistant />
    </div>
  );
};

export default AppShell;
