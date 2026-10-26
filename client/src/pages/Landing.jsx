import { motion } from "framer-motion";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { useStatsQuery } from "@/hooks/useAppData";
import {
  Users,
  MessageCircle,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  CheckCircle2,
} from "lucide-react";

const valuePillars = [
  {
    icon: Users,
    title: "Compatible Roommate Matching",
    desc: "Compare sleep schedules, study habits, cleanliness, and budget before choosing a flatmate or hostel partner.",
    highlight: "92% average compatibility",
  },
  {
    icon: Sparkles,
    title: "Campus Communities",
    desc: "Discover active campus hubs for coding, sports, music, photography, entrepreneurship, and creative clubs.",
    highlight: "80+ college clubs active",
  },
  {
    icon: ShieldCheck,
    title: "Student-Only Verification",
    desc: "Every student can verify their account with their college ID or university email, keeping your circle authentic and safe.",
    highlight: "100% verified peers",
  },
  {
    icon: MessageCircle,
    title: "Safe Real-Time Messaging",
    desc: "Connect 1-on-1 with potential roommates or jump into group discussions with members of your campus clubs.",
    highlight: "Direct & private",
  },
];

const sampleStudents = [
  {
    name: "Aarav Sharma",
    college: "Delhi University",
    course: "B.Tech Computer Science • 2nd Year",
    budget: "₹8,000 - ₹12,000/mo",
    sleep: "Night Owl",
    match: 94,
    avatar: "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=200&auto=format&fit=crop&q=80",
    tags: ["Coding", "Early Rise", "Non-Smoker"],
  },
  {
    name: "Ananya Iyer",
    college: "St. Xavier's College",
    course: "B.A. Economics • 3rd Year",
    budget: "₹10,000 - ₹15,000/mo",
    sleep: "Flexible",
    match: 91,
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&auto=format&fit=crop&q=80",
    tags: ["Music", "Book Club", "Neat Freak"],
  },
];

const Landing = () => {
  const navigate = useNavigate();
  const { data: stats, isLoading: statsLoading } = useStatsQuery();

  const dynamicStats = useMemo(() => {
    if (!stats) {
      return [
        { label: "Verified Students", value: statsLoading ? "..." : "0" },
        { label: "Partner Campuses", value: statsLoading ? "..." : "Coming soon" },
        { label: "Roommate Matches", value: statsLoading ? "..." : "0" },
        { label: "Campus Clubs", value: statsLoading ? "..." : "0" },
      ];
    }

    return [
      {
        label: "Verified Students",
        value: typeof stats.verifiedStudents === "number" ? stats.verifiedStudents.toLocaleString() : "0",
      },
      {
        label: stats.partnerCampusesLabel || (stats.activeCampuses > 0 ? "Active Campuses" : "Partner Campuses"),
        value: stats.partnerCampuses || (stats.activeCampuses > 0 ? `${stats.activeCampuses} Active` : "Coming soon"),
      },
      {
        label: "Roommate Matches",
        value: typeof stats.roommateMatches === "number" ? stats.roommateMatches.toLocaleString() : "0",
      },
      {
        label: "Campus Clubs",
        value: typeof stats.campusClubs === "number" ? stats.campusClubs.toLocaleString() : "0",
      },
    ];
  }, [stats, statsLoading]);

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#242424] font-sans selection:bg-[#C65D3A]/20 selection:text-[#26364A]">
      {/* Navigation Header */}
      <nav className="fixed top-0 w-full z-50 bg-[#FAF7F2]/90 backdrop-blur-md border-b border-[#DED7CC]">
        <div className="max-w-7xl mx-auto flex items-center justify-between h-18 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate("/")}>
            <div className="w-10 h-10 rounded-xl overflow-hidden border border-[#DED7CC] bg-white p-1 shadow-xs">
              <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-display text-xl font-bold text-[#26364A] tracking-tight block leading-none">
                ClgJone
              </span>
              <span className="text-[10px] uppercase font-semibold text-[#74706A] tracking-wider">
                Connect. Discover. Belong.
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              onClick={() => navigate("/login")}
              className="text-[#26364A] hover:bg-[#F1EAE0] font-medium"
            >
              Sign In
            </Button>
            <Button
              variant="hero"
              onClick={() => navigate("/signup")}
              className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] px-5 py-2 rounded-xl font-semibold shadow-xs"
            >
              Join ClgJone
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-32 pb-16 md:pt-40 md:pb-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Hero Left Content */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="lg:col-span-7 space-y-6"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F1EAE0] border border-[#DED7CC] text-xs font-semibold text-[#26364A]">
              <span className="w-2 h-2 rounded-full bg-[#C65D3A]"></span>
              <span>The student community platform</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-[#26364A] leading-[1.15] tracking-tight">
              Find your people. <br />
              <span className="text-[#C65D3A]">Find your place.</span>
            </h1>

            <p className="text-lg text-[#74706A] leading-relaxed max-w-xl">
              ClgJone brings college life together. Discover compatible roommates, connect with students on your campus, join student-led communities, and build a trusted college circle.
            </p>

            {/* Calls to Action */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
              <Button
                variant="hero"
                size="lg"
                onClick={() => navigate("/signup")}
                className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] font-semibold text-base px-8 h-13 rounded-xl shadow-xs flex items-center justify-center gap-2"
              >
                <span>Find Your Community</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={() => navigate("/login")}
                className="border border-[#DED7CC] bg-white text-[#26364A] hover:bg-[#F1EAE0] font-medium text-base px-7 h-13 rounded-xl"
              >
                <span>Find a Roommate</span>
              </Button>
            </div>

            {/* Social proof */}
            <div className="pt-6 border-t border-[#DED7CC]/70 flex items-center gap-4 text-xs text-[#74706A]">
              <div className="flex -space-x-2">
                {sampleStudents.map((s, idx) => (
                  <img
                    key={idx}
                    src={s.avatar}
                    alt={s.name}
                    className="w-9 h-9 rounded-full object-cover border-2 border-[#FAF7F2]"
                  />
                ))}
                <div className="w-9 h-9 rounded-full bg-[#26364A] text-white text-[11px] font-bold flex items-center justify-center border-2 border-[#FAF7F2]">
                  +4k
                </div>
              </div>
              <p>
                <strong className="text-[#26364A] font-semibold">
                  {stats?.verifiedStudents ? `${stats.verifiedStudents.toLocaleString()} verified students` : "Students"}
                </strong>{" "}
                connecting across Indian colleges.
              </p>
            </div>
          </motion.div>

          {/* Hero Right Visual Preview */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.15 }}
            className="lg:col-span-5 relative"
          >
            <div className="bg-white rounded-2xl border border-[#DED7CC] shadow-elevated p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#DED7CC]/70">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#66856A]"></div>
                  <span className="text-xs font-semibold text-[#26364A] uppercase tracking-wider">
                    Roommate Match Preview
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#D6A84F]/15 text-[#8C6B1C] font-semibold text-xs">
                  ★ High Match
                </span>
              </div>

              {/* Sample Profile Card */}
              {sampleStudents.slice(0, 1).map((student) => (
                <div key={student.name} className="space-y-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={student.avatar}
                      alt={student.name}
                      className="w-14 h-14 rounded-2xl object-cover border border-[#DED7CC]"
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="font-display font-bold text-base text-[#26364A]">
                          {student.name}
                        </h4>
                        <ShieldCheck className="w-4 h-4 text-[#66856A]" />
                      </div>
                      <p className="text-xs text-[#74706A]">{student.college}</p>
                      <p className="text-[11px] font-medium text-[#C65D3A] mt-0.5">{student.course}</p>
                    </div>
                  </div>

                  {/* Compatibility Pill */}
                  <div className="bg-[#FAF7F2] border border-[#DED7CC] rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] uppercase font-bold text-[#74706A] tracking-wider block">
                        Compatibility Score
                      </span>
                      <span className="font-display font-bold text-xl text-[#26364A]">
                        {student.match}% Compatible
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-[#74706A] block">Budget</span>
                      <span className="font-semibold text-xs text-[#26364A]">{student.budget}</span>
                    </div>
                  </div>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-1.5">
                    {student.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 bg-[#F1EAE0] text-[#26364A] rounded-lg text-xs font-medium"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {/* Action buttons preview */}
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <Button
                      variant="hero"
                      size="sm"
                      onClick={() => navigate("/signup")}
                      className="w-full bg-[#C65D3A] text-white hover:bg-[#A94A2D] text-xs h-9"
                    >
                      Connect
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => navigate("/signup")}
                      className="w-full text-xs h-9 border-[#DED7CC] text-[#26364A]"
                    >
                      Message
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Decorative Campus Badge */}
            <div className="absolute -bottom-5 -left-5 bg-[#26364A] text-white px-4 py-2.5 rounded-xl shadow-card hidden sm:flex items-center gap-2.5 text-xs font-medium">
              <Sparkles className="w-4 h-4 text-[#D6A84F]" />
              <span>Campus verified profiles only</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Campus Stats Strip */}
      <section className="bg-[#F1EAE0] border-y border-[#DED7CC] py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
          {dynamicStats.map((stat, idx) => (
            <div key={idx} className="space-y-1">
              <p className="font-display text-3xl sm:text-4xl font-bold text-[#26364A]">
                {stat.value}
              </p>
              <p className="text-xs sm:text-sm text-[#74706A] font-medium">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Core Value Pillars Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <span className="text-xs uppercase font-bold tracking-wider text-[#C65D3A]">
            Built for Real College Life
          </span>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#26364A]">
            Everything you need to thrive on campus
          </h2>
          <p className="text-base text-[#74706A]">
            Moving to college or looking for a better living setup? ClgJone helps you find trusted people who match your lifestyle and ambitions.
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {valuePillars.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div
                key={idx}
                className="bg-white rounded-2xl border border-[#DED7CC] p-6 flex flex-col justify-between hover:border-[#C65D3A]/40 transition-colors shadow-card"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex items-center justify-center text-[#C65D3A]">
                    <Icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-display font-bold text-lg text-[#26364A]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#74706A] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
                <div className="pt-4 mt-4 border-t border-[#DED7CC]/60 flex items-center gap-1.5 text-xs font-semibold text-[#C65D3A]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#66856A]" />
                  <span>{item.highlight}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* How ClgJone Works */}
      <section className="py-16 bg-[#F1EAE0]/50 border-y border-[#DED7CC] px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-12">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <span className="text-xs uppercase font-bold tracking-wider text-[#C65D3A]">Simple 3-Step Process</span>
            <h2 className="font-display text-3xl font-bold text-[#26364A]">How ClgJone works</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="bg-white rounded-2xl p-6 border border-[#DED7CC] space-y-3">
              <span className="font-display font-bold text-3xl text-[#D6A84F]">01</span>
              <h3 className="font-display font-bold text-lg text-[#26364A]">Create your profile</h3>
              <p className="text-sm text-[#74706A] leading-relaxed">
                Add your college, course, year, and roommate preferences including sleep schedule, cleanliness, budget, and habits.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-[#DED7CC] space-y-3">
              <span className="font-display font-bold text-3xl text-[#C65D3A]">02</span>
              <h3 className="font-display font-bold text-lg text-[#26364A]">Discover students & clubs</h3>
              <p className="text-sm text-[#74706A] leading-relaxed">
                Browse verified campus peers with our compatibility engine and explore student-led communities for coding, music, and sports.
              </p>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-[#DED7CC] space-y-3">
              <span className="font-display font-bold text-3xl text-[#26364A]">03</span>
              <h3 className="font-display font-bold text-lg text-[#26364A]">Connect with confidence</h3>
              <p className="text-sm text-[#74706A] leading-relaxed">
                Send connection requests, chat 1-on-1, finalize flatmate terms, or join community meetups in real-time.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Safety Banner */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
        <div className="bg-[#26364A] text-white rounded-3xl p-8 sm:p-12 shadow-elevated grid md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-semibold text-[#D6A84F]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Campus Trust First</span>
            </div>
            <h2 className="font-display text-3xl font-bold text-white leading-tight">
              Designed for student safety and peace of mind
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed">
              We know safety is your top priority when meeting flatmates. ClgJone features student ID verification, report/block controls, and community guidelines created by students.
            </p>
          </div>
          <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#66856A] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-sm text-white">Student ID Badges</h4>
                <p className="text-xs text-gray-300">Verified institutional badges ensure you're interacting with real classmates.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#66856A] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-sm text-white">Privacy Controls</h4>
                <p className="text-xs text-gray-300">You decide who sees your contact details and living preferences.</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#66856A] shrink-0 mt-0.5" />
              <div>
                <h4 className="font-semibold text-sm text-white">Zero Broker / Spam Guarantee</h4>
                <p className="text-xs text-gray-300">Direct student-to-student network with strict moderation.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="pb-24 pt-8 px-4 sm:px-6 lg:px-8 text-center max-w-3xl mx-auto space-y-6">
        <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#26364A]">
          Ready to find your college crew?
        </h2>
        <p className="text-base text-[#74706A]">
          Join thousands of students finding roommates and belonging to vibrant campus communities today.
        </p>
        <div className="pt-2">
          <Button
            variant="hero"
            size="lg"
            onClick={() => navigate("/signup")}
            className="bg-[#C65D3A] text-white hover:bg-[#A94A2D] font-semibold text-base px-8 h-13 rounded-xl shadow-xs"
          >
            Get Started — Free for Students
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#FAF7F2] border-t border-[#DED7CC] py-12 px-4 sm:px-6 lg:px-8 text-xs text-[#74706A]">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md overflow-hidden bg-white border border-[#DED7CC]">
              <img src="/Logo.png" alt="ClgJone" className="w-full h-full object-contain" />
            </div>
            <span className="font-display font-bold text-sm text-[#26364A]">ClgJone</span>
            <span className="text-[11px] text-[#74706A] ml-2">© 2026 ClgJone. Connect. Discover. Belong.</span>
          </div>
          <div className="flex items-center gap-6">
            <button onClick={() => navigate("/login")} className="hover:text-[#26364A]">Sign In</button>
            <button onClick={() => navigate("/signup")} className="hover:text-[#26364A]">Sign Up</button>
            <a href="#privacy" className="hover:text-[#26364A]">Privacy Policy</a>
            <a href="#terms" className="hover:text-[#26364A]">Terms of Service</a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
