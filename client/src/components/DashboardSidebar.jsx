import React from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Calendar,
  Sparkles,
  MessageCircle,
  Bell,
  User,
} from "lucide-react";

const sidebarGroups = [
  {
    title: "Dashboard",
    items: [
      { key: "overview", label: "Overview", icon: LayoutDashboard },
    ],
  },
  {
    title: "People",
    items: [
      { key: "roommates", label: "Roommates", icon: Users },
      { key: "connections", label: "Connections", icon: UserCheck, badgeKey: "connections" },
    ],
  },
  {
    title: "Campus",
    items: [
      { key: "events", label: "Events", icon: Calendar },
      { key: "communities", label: "Communities", icon: Sparkles, isRoute: true, path: "/communities" },
    ],
  },
  {
    title: "Communication",
    items: [
      { key: "chats", label: "Chats", icon: MessageCircle },
      { key: "notifications", label: "Notifications", icon: Bell, badgeKey: "notifications" },
    ],
  },
  {
    title: "Account",
    items: [
      { key: "profile", label: "Profile", icon: User },
    ],
  },
];

export const DashboardSidebar = ({
  activeTab = "overview",
  onSelectTab,
  unreadNotifications = 0,
  pendingConnectionsCount = 0,
  className = "",
  onItemClick,
}) => {
  const navigate = useNavigate();

  const handleItemClick = (item) => {
    if (item.isRoute && item.path) {
      navigate(item.path);
    } else if (onSelectTab) {
      onSelectTab(item.key);
    }
    if (onItemClick) {
      onItemClick();
    }
  };

  return (
    <aside
      className={`w-full lg:w-[230px] xl:w-[240px] shrink-0 bg-white rounded-2xl border border-[#DED7CC] p-3 shadow-xs space-y-4 ${className}`}
      aria-label="Dashboard Sidebar Navigation"
    >
      {sidebarGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          <div className="px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#74706A]">
            {group.title}
          </div>

          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = !item.isRoute && activeTab === item.key;
              const badgeCount =
                item.badgeKey === "notifications"
                  ? unreadNotifications
                  : item.badgeKey === "connections"
                  ? pendingConnectionsCount
                  : 0;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleItemClick(item)}
                  className={`w-full relative flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-sm transition-all duration-150 group text-left ${
                    isActive
                      ? "bg-[#26364A]/6 text-[#26364A] font-semibold"
                      : "text-[#74706A] hover:text-[#26364A] hover:bg-[#F1EAE0]/70 font-medium"
                  }`}
                >
                  {/* Subtle Accent Indicator */}
                  {isActive && (
                    <span
                      className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full bg-[#C65D3A]"
                      aria-hidden="true"
                    />
                  )}

                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        isActive
                          ? "text-[#C65D3A]"
                          : "text-[#74706A] group-hover:text-[#26364A]"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  {/* Badges */}
                  {badgeCount > 0 && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                        isActive
                          ? "bg-[#C65D3A] text-white"
                          : "bg-[#26364A]/10 text-[#26364A]"
                      }`}
                    >
                      {badgeCount > 9 ? "9+" : badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </aside>
  );
};

export default DashboardSidebar;
