import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { useToast } from "@/hooks/use-toast";
import { useCommunitiesQuery, QUERY_KEYS } from "@/hooks/useAppData";
import { useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  Users,
  Code,
  Trophy,
  Music,
  Gamepad2,
  Camera,
  Briefcase,
  GraduationCap,
  Calendar,
  Plus,
  MessageCircle,
  Check,
  Search,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateCommunityModal } from "@/components/CreateCommunityModal";

const categories = [
  { id: "all", label: "All Hubs", icon: Sparkles },
  { id: "coding", label: "Coding & Tech", icon: Code },
  { id: "sports", label: "Sports & Fitness", icon: Trophy },
  { id: "music", label: "Music & Performing Arts", icon: Music },
  { id: "gaming", label: "Gaming & Esports", icon: Gamepad2 },
  { id: "photography", label: "Photography & Design", icon: Camera },
  { id: "entrepreneurship", label: "Entrepreneurship & Startups", icon: Briefcase },
  { id: "clubs", label: "College Clubs", icon: GraduationCap },
  { id: "events", label: "Events & Meetups", icon: Calendar },
];

const sampleDefaultCommunities = [
  {
    _id: "seed_coding",
    name: "Web & Systems Builders Club",
    category: "Coding & Tech",
    description: "Collaborative projects, open-source building, hackathons, and mock technical interview sessions.",
    memberCount: 142,
    isMember: false,
    college: "Campus Open Hub",
  },
  {
    _id: "seed_sports",
    name: "Campus Football & Futsal League",
    category: "Sports & Fitness",
    description: "Weekly friendly matches, weekend turf bookings, and inter-college tournaments.",
    memberCount: 88,
    isMember: false,
    college: "Delhi / NCR Campuses",
  },
  {
    _id: "seed_music",
    name: "Acoustic Jam & Indie Artists",
    category: "Music & Performing Arts",
    description: "Jam sessions on campus lawns, open mics, songwriting collabs, and band formations.",
    memberCount: 64,
    isMember: false,
    college: "All Campuses",
  },
  {
    _id: "seed_gaming",
    name: "Valorant & BGMI Campus Squads",
    category: "Gaming & Esports",
    description: "Custom scrims, competitive college leaderboards, and casual gaming nights.",
    memberCount: 110,
    isMember: false,
    college: "Open Community",
  },
  {
    _id: "seed_photo",
    name: "Campus Photowalks & Visual Storytelling",
    category: "Photography & Design",
    description: "Weekend photo outings, Adobe Lightroom editing circles, and design critiques.",
    memberCount: 53,
    isMember: false,
    college: "Creative Collective",
  },
  {
    _id: "seed_startup",
    name: "Student Founders & Product Builders",
    category: "Entrepreneurship & Startups",
    description: "Pitch practice, co-founder discovery, grant applications, and early product feedback.",
    memberCount: 97,
    isMember: false,
    college: "Cross-University",
  },
];

const Communities = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: serverCommunities, isLoading, refetch } = useCommunitiesQuery();

  const [localSeedOverrides, setLocalSeedOverrides] = useState({});
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);

  const rawCommunities = useMemo(() => {
    if (serverCommunities && serverCommunities.length > 0) {
      return serverCommunities;
    }
    return sampleDefaultCommunities;
  }, [serverCommunities]);

  const communities = useMemo(() => {
    return rawCommunities.map((c) => {
      if (localSeedOverrides[c._id]) {
        return { ...c, ...localSeedOverrides[c._id] };
      }
      return c;
    });
  }, [rawCommunities, localSeedOverrides]);

  const handleJoinToggle = async (community) => {
    try {
      setActionLoadingId(community._id);
      if (community._id.startsWith("seed_")) {
        // Local state toggle for seed items
        setLocalSeedOverrides((prev) => ({
          ...prev,
          [community._id]: {
            isMember: !community.isMember,
            memberCount: community.isMember ? (community.memberCount || 1) - 1 : (community.memberCount || 0) + 1,
          },
        }));
        toast({
          title: community.isMember ? "Left Community" : "Joined Community!",
          description: `You are ${community.isMember ? "no longer in" : "now a member of"} ${community.name}.`,
        });
        return;
      }

      if (community.isMember) {
        await api.post(`/api/communities/${community._id}/leave`);
      } else {
        await api.post(`/api/communities/${community._id}/join`);
      }
      queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
      toast({
        title: community.isMember ? "Left Community" : "Joined Community!",
        description: `Successfully updated membership for ${community.name}.`,
      });
    } catch (err) {
      toast({
        title: "Action failed",
        description: err.message || "Could not update membership.",
        variant: "destructive",
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const filteredCommunities = useMemo(() => {
    return communities.filter((c) => {
      if (searchQuery) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = c.name?.toLowerCase().includes(q);
        const matchDesc = c.description?.toLowerCase().includes(q);
        const matchCat = c.category?.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchCat) return false;
      }

      if (selectedCategory !== "all") {
        const catObj = categories.find((cat) => cat.id === selectedCategory);
        if (catObj && !c.category?.toLowerCase().includes(catObj.label.toLowerCase().split(" ")[0])) {
          return false;
        }
      }

      return true;
    });
  }, [communities, searchQuery, selectedCategory]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#DED7CC] pb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F1EAE0] text-xs font-semibold text-[#26364A] mb-2">
            <Sparkles className="w-3.5 h-3.5 text-[#C65D3A]" />
            <span>Student-Led Campus Hubs</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#26364A]">Campus Communities</h1>
          <p className="text-sm text-[#74706A] mt-1">
            Join student clubs, tech circles, music collectives, and hobby groups across your college campus.
          </p>
        </div>

        <Button
          variant="hero"
          onClick={() => setIsCreateOpen(true)}
          className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] font-medium text-sm h-11 px-5 rounded-xl shadow-xs"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Create Community
        </Button>
      </div>

      {/* Category Pills Strip */}
      <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
        {categories.map((cat) => {
          const active = selectedCategory === cat.id;
          const Icon = cat.icon;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#26364A] text-white shadow-xs"
                  : "bg-white border border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? "text-[#D6A84F]" : "text-[#74706A]"}`} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Search Input Bar */}
      <div className="bg-white rounded-2xl border border-[#DED7CC] p-3 shadow-card">
        <div className="relative">
          <Search className="w-4 h-4 text-[#74706A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search communities by name, topic, or description..."
            className="w-full pl-10 pr-4 py-2 bg-[#FAF7F2] border border-[#DED7CC] rounded-xl text-xs text-[#242424] placeholder-[#74706A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
          />
        </div>
      </div>

      {/* Communities Directory Grid */}
      {isLoading && !serverCommunities ? (
        <div className="py-24 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#C65D3A] animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#74706A]">Loading campus communities...</p>
        </div>
      ) : filteredCommunities.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DED7CC] p-12 text-center space-y-3 max-w-lg mx-auto">
          <Users className="w-12 h-12 text-[#74706A]/40 mx-auto" />
          <h3 className="font-display font-bold text-lg text-[#26364A]">No communities in this category yet</h3>
          <p className="text-sm text-[#74706A]">
            Be the pioneer! Start the first student community for this category on ClgJone.
          </p>
          <Button
            variant="hero"
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="mt-2 bg-[#C65D3A] text-white hover:bg-[#A94A2D]"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Create Community
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredCommunities.map((comm) => {
            const isLoadingAction = actionLoadingId === comm._id;

            return (
              <div
                key={comm._id}
                className="bg-white rounded-2xl border border-[#DED7CC] p-6 shadow-card hover:border-[#C65D3A]/40 transition-all duration-150 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Category Pill and Member Count */}
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2.5 py-1 bg-[#FAF7F2] border border-[#DED7CC] text-[#26364A] font-semibold rounded-lg text-[11px]">
                      {comm.category || "General"}
                    </span>
                    <span className="text-[#74706A] flex items-center gap-1 font-medium">
                      <Users className="w-3.5 h-3.5" />
                      {comm.memberCount || 1} members
                    </span>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="font-display font-bold text-lg text-[#26364A] hover:text-[#C65D3A] transition-colors">
                      {comm.name}
                    </h3>
                    {comm.college && (
                      <p className="text-[11px] text-[#C65D3A] font-medium mt-0.5">{comm.college}</p>
                    )}
                    <p className="text-xs text-[#74706A] leading-relaxed mt-2 line-clamp-3">
                      {comm.description || "A student community for discussions, sharing resources, and hosting meetups."}
                    </p>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div className="mt-6 pt-4 border-t border-[#DED7CC]/60 flex items-center gap-2">
                  <Button
                    variant={comm.isMember ? "outline" : "hero"}
                    size="sm"
                    disabled={isLoadingAction}
                    onClick={() => handleJoinToggle(comm)}
                    className={`flex-1 text-xs h-9 ${
                      comm.isMember
                        ? "bg-[#66856A]/10 text-[#66856A] border-[#66856A]/30 hover:bg-[#66856A]/20"
                        : "bg-[#C65D3A] text-white hover:bg-[#A94A2D]"
                    }`}
                  >
                    {isLoadingAction ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : comm.isMember ? (
                      <>
                        <Check className="w-3.5 h-3.5 mr-1" /> Joined
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5 mr-1" /> Join Hub
                      </>
                    )}
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/chat?mode=community&communityId=${comm._id}`)}
                    className="h-9 px-3.5 border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
                    title="Open community chat discussions"
                  >
                    <MessageCircle className="w-4 h-4 mr-1.5 text-[#74706A]" />
                    <span className="text-xs">Chat</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Community Modal */}
      <CreateCommunityModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          queryClient.invalidateQueries({ queryKey: QUERY_KEYS.communities });
          refetch();
        }}
      />
    </div>
  );
};

export default Communities;
