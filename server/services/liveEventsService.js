// Live college events from free public sources (no API keys):
//   - Unstop      : Indian college hackathons, competitions, quizzes, workshops
//   - Devpost     : online hackathons
//   - Codeforces  : upcoming coding contests (official API)
// Results are put into one shape and cached for 3 hours, so the apps load
// fast and we don't hit the sources on every request. If a source fails,
// the others still show; if all fail, the last good list is served.
import logger from "../utils/logger.js";

const CACHE_MS = 3 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15000;
const UA = "Mozilla/5.0 (compatible; ClgJoneEvents/1.0; +https://clgjone-web.vercel.app)";
const DAY_MS = 24 * 60 * 60 * 1000;

let cache = { events: [], fetchedAt: 0, sources: {} };
let inflight = null;

const fetchJson = async (url) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: controller.signal });
    if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
};

const stripHtml = (s) => String(s || "").replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const toIso = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const formatInr = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** OPEN / CLOSING_SOON (deadline within 3 days) / UPCOMING / CLOSED */
export const computeStatus = ({ deadline, startDate, open }, now = Date.now()) => {
  const dl = deadline ? new Date(deadline).getTime() : null;
  if (dl && dl < now) return "CLOSED";
  if (open === false) return startDate && new Date(startDate).getTime() > now ? "UPCOMING" : "CLOSED";
  if (dl && dl - now <= 3 * DAY_MS) return "CLOSING_SOON";
  if (startDate && new Date(startDate).getTime() > now && open == null) return "UPCOMING";
  return "OPEN";
};

const UNSTOP_CATEGORY = {
  hackathons: "Hackathon",
  competitions: "Competition",
  quizzes: "Quiz",
  workshops: "Workshop",
};

export const normalizeUnstop = (item, kind, now = Date.now()) => {
  const addr = item.address_with_country_logo || {};
  const cashTotal = (item.prizes || []).reduce((sum, p) => sum + (Number(p.cash) || 0), 0);
  const deadline = toIso(item.regnRequirements?.end_regn_dt);
  const startDate = toIso(item.regnRequirements?.start_regn_dt);
  const mode = ["online", "offline", "hybrid"].includes(item.region) ? item.region : "online";
  const tags = (item.filters || [])
    .map((f) => f?.name)
    .filter(Boolean)
    .slice(0, 4);
  return {
    id: `unstop-${item.id}`,
    source: "Unstop",
    category: UNSTOP_CATEGORY[kind] || "Competition",
    title: stripHtml(item.title),
    organizer: stripHtml(item.organisation?.name) || "Unstop",
    logo: item.logoUrl2 || "",
    url: item.seo_url || (item.public_url ? `https://unstop.com/${item.public_url}` : "https://unstop.com"),
    mode,
    city: addr.city || "",
    state: addr.state || "",
    startDate,
    endDate: toIso(item.end_date),
    deadline,
    prize: cashTotal > 0 ? formatInr(cashTotal) : "",
    tags,
    status: computeStatus({ deadline, open: item.regn_open === 1 ? true : item.regn_open === 0 ? false : null }, now),
  };
};

export const normalizeDevpost = (h, now = Date.now()) => {
  // "Oct 30 - Dec 04, 2026" -> end date Dec 04, 2026
  const period = String(h.submission_period_dates || "");
  const endPart = period.split("-").pop()?.trim();
  const endDate = toIso(endPart);
  const open = h.open_state === "open";
  return {
    id: `devpost-${h.id}`,
    source: "Devpost",
    category: "Hackathon",
    title: stripHtml(h.title),
    organizer: stripHtml(h.organization_name) || "Devpost",
    logo: h.thumbnail_url ? (h.thumbnail_url.startsWith("//") ? `https:${h.thumbnail_url}` : h.thumbnail_url) : "",
    url: h.url || "https://devpost.com/hackathons",
    mode: h.displayed_location?.location === "Online" ? "online" : "offline",
    city: h.displayed_location?.location === "Online" ? "" : stripHtml(h.displayed_location?.location),
    state: "",
    startDate: null,
    endDate,
    deadline: endDate,
    prize: stripHtml(h.prize_amount),
    tags: (h.themes || []).map((t) => t?.name).filter(Boolean).slice(0, 4),
    status: h.open_state === "upcoming" ? "UPCOMING" : computeStatus({ deadline: endDate, open }, now),
  };
};

export const normalizeCodeforces = (c, now = Date.now()) => {
  const start = c.startTimeSeconds ? new Date(c.startTimeSeconds * 1000).toISOString() : null;
  const end = c.startTimeSeconds ? new Date((c.startTimeSeconds + (c.durationSeconds || 0)) * 1000).toISOString() : null;
  return {
    id: `codeforces-${c.id}`,
    source: "Codeforces",
    category: "Coding Contest",
    title: c.name,
    organizer: "Codeforces",
    logo: "",
    url: `https://codeforces.com/contests/${c.id}`,
    mode: "online",
    city: "",
    state: "",
    startDate: start,
    endDate: end,
    deadline: start,
    prize: "",
    tags: [c.type, `${Math.round((c.durationSeconds || 0) / 3600)}h`].filter(Boolean),
    status: start && new Date(start).getTime() - now <= 3 * DAY_MS ? "CLOSING_SOON" : "UPCOMING",
  };
};

const loadUnstop = async () => {
  const kinds = Object.keys(UNSTOP_CATEGORY);
  const lists = await Promise.all(
    kinds.map(async (kind) => {
      const j = await fetchJson(
        `https://unstop.com/api/public/opportunity/search-result?opportunity=${kind}&page=1&per_page=30&oppstatus=open`
      );
      return (j?.data?.data || []).map((item) => normalizeUnstop(item, kind));
    })
  );
  return lists.flat();
};

const loadDevpost = async () => {
  const j = await fetchJson("https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&page=1");
  return (j?.hackathons || []).slice(0, 30).map((h) => normalizeDevpost(h));
};

const loadCodeforces = async () => {
  const j = await fetchJson("https://codeforces.com/api/contest.list?gym=false");
  return (j?.result || []).filter((c) => c.phase === "BEFORE").slice(0, 20).map((c) => normalizeCodeforces(c));
};

const SOURCES = { Unstop: loadUnstop, Devpost: loadDevpost, Codeforces: loadCodeforces };

const refresh = async () => {
  const results = await Promise.allSettled(Object.values(SOURCES).map((fn) => fn()));
  const names = Object.keys(SOURCES);
  const sources = {};
  const events = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      sources[names[i]] = { ok: true, count: r.value.length };
      events.push(...r.value);
    } else {
      sources[names[i]] = { ok: false, error: r.reason?.message || "failed" };
      logger.warn(`Live events: ${names[i]} failed - ${r.reason?.message}`);
    }
  });

  // Keep only events that are still worth showing, de-duplicated, soonest deadline first
  const seen = new Set();
  const cleaned = events
    .filter((e) => e.title && e.status !== "CLOSED")
    .filter((e) => {
      const key = e.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (new Date(a.deadline || a.endDate || 8.64e15) - new Date(b.deadline || b.endDate || 8.64e15)));

  if (cleaned.length === 0 && cache.events.length > 0) {
    // every source failed - keep serving the last good list
    return { ...cache, sources, stale: true };
  }
  cache = { events: cleaned, fetchedAt: Date.now(), sources };
  return cache;
};

export const getLiveEvents = async ({ force = false } = {}) => {
  const fresh = Date.now() - cache.fetchedAt < CACHE_MS;
  if (fresh && !force && cache.events.length) return cache;
  if (!inflight) {
    inflight = refresh().finally(() => {
      inflight = null;
    });
  }
  return inflight;
};

// For tests
export const _resetLiveEventsCache = () => {
  cache = { events: [], fetchedAt: 0, sources: {} };
  inflight = null;
};
