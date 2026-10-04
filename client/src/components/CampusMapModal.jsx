import { useState } from "react";
import { X, MapPin, Search, Navigation, Building2, BookOpen, Utensils, Dumbbell, Users } from "lucide-react";
import { Button } from "@/components/ui/button";

const CAMPUS_LOCATIONS = [
  {
    id: 1,
    name: "North Student Dorms",
    category: "Housing",
    coords: { x: "25%", y: "30%" },
    description: "Modern student apartments with single & shared rooms. 5 min walk to Engineering block.",
    matchesCount: 14,
    icon: Building2,
    color: "bg-blue-500",
  },
  {
    id: 2,
    name: "Central Library & Study Commons",
    category: "Libraries",
    coords: { x: "50%", y: "45%" },
    description: "24/7 quiet study zones, group project rooms, cafe, and high-speed campus WiFi.",
    matchesCount: 22,
    icon: BookOpen,
    color: "bg-amber-500",
  },
  {
    id: 3,
    name: "South Quad Dining Hall",
    category: "Dining",
    coords: { x: "70%", y: "60%" },
    description: "Organic dining hall, coffee bar, vegan options, and weekend food popups.",
    matchesCount: 9,
    icon: Utensils,
    color: "bg-emerald-500",
  },
  {
    id: 4,
    name: "Campus Recreation & Gym",
    category: "Sports",
    coords: { x: "30%", y: "75%" },
    description: "Olympic pool, basketball courts, fitness studio, and climbing wall.",
    matchesCount: 11,
    icon: Dumbbell,
    color: "bg-rose-500",
  },
  {
    id: 5,
    name: "Student Union & Hub",
    category: "Student Center",
    coords: { x: "65%", y: "35%" },
    description: "Campus events, student council, roommate meetups, and gaming lounge.",
    matchesCount: 31,
    icon: Users,
    color: "bg-purple-500",
  },
];

const CATEGORIES = ["All", "Housing", "Libraries", "Dining", "Student Center", "Sports"];

export const CampusMapModal = ({ isOpen, onClose }) => {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [activePin, setActivePin] = useState(CAMPUS_LOCATIONS[0]);

  if (!isOpen) return null;

  const filteredLocations = CAMPUS_LOCATIONS.filter((loc) => {
    const matchesCat = selectedCategory === "All" || loc.category === selectedCategory;
    const matchesSearch = loc.name.toLowerCase().includes(searchQuery.toLowerCase()) || loc.category.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-surface-container-lowest border border-outline-variant/20 rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-outline-variant/10 bg-surface-container-low">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Navigation className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-xl text-on-surface">Explore Campus Map</h3>
              <p className="text-xs text-on-surface-variant">Locate dorms, libraries, dining halls, and roommates nearby</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-surface-container-high text-on-surface-variant transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter and Search Bar */}
        <div className="p-4 border-b border-outline-variant/10 flex flex-col md:flex-row gap-3 items-center justify-between bg-surface-container-lowest">
          {/* Category Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 scrollbar-none">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                  selectedCategory === cat
                    ? "bg-primary text-on-primary shadow-sm"
                    : "bg-surface-container-high text-on-surface-variant hover:bg-surface-container"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 absolute left-3 top-3 text-on-surface-variant/70" />
            <input
              type="text"
              placeholder="Search campus buildings..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-9 pr-4 rounded-full bg-surface-container-low text-xs border border-outline-variant/20 focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        {/* Main Map Content Area */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 overflow-hidden relative">
          {/* Interactive Map Visual */}
          <div className="lg:col-span-2 relative bg-slate-900 min-h-[320px] overflow-hidden flex items-center justify-center border-r border-outline-variant/10">
            {/* Grid Pattern Background overlay */}
            <div
              className="absolute inset-0 opacity-20"
              style={{
                backgroundImage: `radial-gradient(circle, #6750a4 1px, transparent 1px)`,
                backgroundSize: "24px 24px",
              }}
            ></div>

            {/* Stylized Campus Map Artwork */}
            <div className="relative w-full h-full min-h-[340px] bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 p-6 flex flex-col justify-between select-none">
              {/* Decorative Campus Roads & Zones */}
              <div className="absolute top-1/2 left-0 right-0 h-4 bg-slate-700/40 -rotate-6 blur-[1px]"></div>
              <div className="absolute top-0 bottom-0 left-1/2 w-4 bg-slate-700/40 rotate-12 blur-[1px]"></div>

              {/* Pins */}
              {filteredLocations.map((loc) => {
                const IconComponent = loc.icon;
                const isActive = activePin?.id === loc.id;
                return (
                  <button
                    key={loc.id}
                    onClick={() => setActivePin(loc)}
                    style={{ left: loc.coords.x, top: loc.coords.y }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 group z-20 transition-transform ${
                      isActive ? "scale-125 z-30" : "hover:scale-110"
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full ${loc.color} text-white flex items-center justify-center shadow-lg border-2 border-white ring-4 ${
                        isActive ? "ring-primary/50 animate-pulse" : "ring-transparent"
                      }`}
                    >
                      <IconComponent className="w-5 h-5" />
                    </div>
                    <div className="hidden md:block bg-surface/90 backdrop-blur-md px-2.5 py-1 rounded-lg text-[11px] font-bold text-on-surface shadow-md border border-outline-variant/20 whitespace-nowrap">
                      {loc.name}
                    </div>
                  </button>
                );
              })}

              <div className="relative z-10 self-end bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full text-[10px] text-white/80 border border-white/10 flex items-center gap-1.5">
                <MapPin className="w-3 h-3 text-primary" /> Live Interactive Campus View
              </div>
            </div>
          </div>

          {/* Selected Building Details Sidebar */}
          <div className="lg:col-span-1 p-6 bg-surface-container-lowest flex flex-col justify-between overflow-y-auto">
            {activePin ? (
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-bold">
                  {activePin.category}
                </div>

                <h4 className="font-display font-bold text-2xl text-on-surface">{activePin.name}</h4>
                
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  {activePin.description}
                </p>

                <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant font-medium">Compatible Roommates Nearby:</span>
                    <span className="font-bold text-primary">{activePin.matchesCount} students</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant font-medium">Walking distance from main quad:</span>
                    <span className="font-semibold text-on-surface">3-5 mins</span>
                  </div>
                </div>

                <div className="pt-2">
                  <Button
                    onClick={() => {
                      onClose();
                    }}
                    className="w-full rounded-xl bg-primary text-on-primary h-11 text-xs font-bold shadow-md"
                  >
                    View Roommates Near {activePin.name}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-on-surface-variant/50 text-xs">
                Select a pin on the map to view details.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
