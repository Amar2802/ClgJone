import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, MapPin, Clock, Trophy, Loader2, RefreshCw, Radio } from "lucide-react";
import { api } from "@/services/api";
import { Button } from "@/components/ui/button";

// Live college events (Unstop, Devpost, Codeforces) from our server's /api/events/live feed.
// Same data the mobile app's Events screen shows.

const CATEGORIES = ["All", "Hackathon", "Competition", "Quiz", "Workshop", "Coding Contest"];
const STATUSES = [
  { key: "ALL", label: "All" },
  { key: "OPEN", label: "Open" },
  { key: "CLOSING_SOON", label: "Closing soon" },
  { key: "UPCOMING", label: "Upcoming" },
];
const ONLINE = "Online / Remote";

const STATUS_STYLE = {
  OPEN: "bg-[#66856A]/10 text-[#66856A]",
  CLOSING_SOON: "bg-[#C65D3A]/10 text-[#C65D3A]",
  UPCOMING: "bg-[#26364A]/10 text-[#26364A]",
};
const STATUS_LABEL = { OPEN: "Open", CLOSING_SOON: "Closing soon", UPCOMING: "Upcoming" };

const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

const placeOf = (e) => (e.mode === "online" ? ONLINE : e.state || "Other");

const LiveEventCard = ({ event }) => {
  const deadline = event.deadline ? new Date(event.deadline) : null;
  const place =
    event.mode === "online" ? "Online" : [event.city, event.state].filter(Boolean).join(", ") || "Offline";

  return (
    <div className="bg-white rounded-2xl border border-[#DED7CC] shadow-xs hover:border-[#26364A]/25 hover:shadow-sm transition-all duration-200 flex flex-col justify-between p-5">
      <div>
        <div className="flex items-start gap-3.5 mb-3">
          {event.logo ? (
            <img
              src={event.logo}
              alt=""
              loading="lazy"
              className="w-12 h-12 rounded-xl border border-[#DED7CC] object-cover bg-[#FAF7F2] shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-[#FAF7F2] border border-[#DED7CC] flex flex-col items-center justify-center shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#C65D3A] leading-tight">
                {deadline ? deadline.toLocaleString("en-US", { month: "short" }) : "—"}
              </span>
              <span className="text-base font-bold text-[#26364A] leading-none mt-0.5">
                {deadline ? deadline.getDate() : ""}
              </span>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-display font-semibold text-sm sm:text-base text-[#26364A] line-clamp-2" title={event.title}>
                {event.title}
              </h4>
              {STATUS_LABEL[event.status] && (
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${STATUS_STYLE[event.status]}`}>
                  {STATUS_LABEL[event.status]}
                </span>
              )}
            </div>
            <p className="text-xs text-[#C65D3A] font-medium truncate mt-0.5" title={event.organizer}>
              {event.organizer}
            </p>
          </div>
        </div>

        <div className="space-y-1.5 text-xs text-[#74706A]">
          <p className="flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{place}</span>
          </p>
          {deadline && (
            <p className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              {event.category === "Coding Contest" ? "Starts" : "Register by"} {formatDate(event.deadline)}
            </p>
          )}
          {event.prize && (
            <p className="flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 shrink-0 text-[#D6A84F]" />
              Prizes: {event.prize}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 mt-3">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#FAF7F2] border border-[#DED7CC] text-[#26364A]">
            {event.category}
          </span>
          {event.tags?.slice(0, 2).map((t) => (
            <span key={t} className="px-2 py-0.5 rounded-md text-[10px] bg-[#F1EAE0] text-[#74706A]">
              {t}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[#DED7CC]/60 flex items-center justify-between">
        <span className="text-[10px] text-[#74706A]">via {event.source}</span>
        <a
          href={event.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#C65D3A] hover:text-[#A94A2D]"
        >
          Register <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
};

export const LiveEventsSection = () => {
  const [category, setCategory] = useState("All");
  const [status, setStatus] = useState("ALL");
  const [place, setPlace] = useState("All India");
  const [visible, setVisible] = useState(12);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["liveEvents"],
    queryFn: () => api.get("/api/events/live"),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });

  const events = useMemo(() => data?.events || [], [data]);

  const places = useMemo(() => {
    const states = [...new Set(events.filter((e) => e.mode !== "online" && e.state).map((e) => e.state))].sort();
    return ["All India", ONLINE, ...states];
  }, [events]);

  const filtered = useMemo(
    () =>
      events.filter(
        (e) =>
          (category === "All" || e.category === category) &&
          (status === "ALL" || e.status === status) &&
          (place === "All India" || placeOf(e) === place)
      ),
    [events, category, status, place]
  );

  return (
    <div className="space-y-4 pt-2">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h3 className="font-display font-bold text-lg text-[#26364A] flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#C65D3A]" /> Live college events
          </h3>
          <p className="text-xs text-[#74706A] mt-0.5">
            Hackathons, fests, quizzes and workshops across India - updated every few hours.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={place}
            onChange={(e) => {
              setPlace(e.target.value);
              setVisible(12);
            }}
            className="h-8 px-2 bg-white border border-[#DED7CC] rounded-lg text-xs text-[#26364A] focus:outline-none focus:ring-2 focus:ring-[#C65D3A]"
            aria-label="Filter by state"
          >
            {places.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching} className="h-8 text-xs rounded-lg">
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              setCategory(c);
              setVisible(12);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
              category === c
                ? "bg-[#26364A] text-white shadow-xs"
                : "bg-white border border-[#DED7CC] text-[#26364A] hover:bg-[#F1EAE0]"
            }`}
          >
            {c === "All" ? "All" : `${c}s`}
          </button>
        ))}
      </div>

      <div className="flex gap-2 flex-wrap">
        {STATUSES.map((s) => (
          <Button
            key={s.key}
            variant={status === s.key ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setStatus(s.key);
              setVisible(12);
            }}
            className="rounded-lg text-xs h-7"
          >
            {s.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="py-16 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-[#C65D3A] animate-spin mx-auto" />
          <p className="text-xs text-[#74706A]">Loading live events... (first load can take up to a minute)</p>
        </div>
      ) : isError ? (
        <div className="bg-white rounded-2xl border border-[#DED7CC] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-[#26364A]">Couldn't load live events</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="text-xs">
            Try again
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DED7CC] p-8 text-center text-sm text-[#74706A]">
          No live events match these filters.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.slice(0, visible).map((e) => (
              <LiveEventCard key={e.id} event={e} />
            ))}
          </div>
          {filtered.length > visible && (
            <div className="text-center">
              <Button variant="outline" size="sm" onClick={() => setVisible((v) => v + 12)} className="text-xs rounded-lg">
                Show more ({filtered.length - visible} left)
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default LiveEventsSection;
