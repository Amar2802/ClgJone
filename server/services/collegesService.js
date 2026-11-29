// Search Indian colleges & universities from the official AISHE directory
// (Ministry of Education, dashboard.aishe.gov.in, Open Government License - India).
// The list (data/colleges.json) is loaded once and searched in memory.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const DATA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "colleges.json");

let index = null;

const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// "G.L. Bajaj" -> also "gl", so typing "gl bajaj" works
const withJoinedInitials = (ws) => {
  const out = [...ws];
  let run = "";
  for (const w of [...ws, ""]) {
    if (w.length === 1) run += w;
    else {
      if (run.length > 1) out.push(run);
      run = "";
    }
  }
  return out;
};

// Common names for districts/cities that the official list spells differently
const PLACE_ALIASES = {
  "gautam buddha nagar": "noida greater noida",
  gurgaon: "gurugram",
  gurugram: "gurgaon",
  "bengaluru urban": "bangalore",
  "bengaluru rural": "bangalore",
  mumbai: "bombay",
  "mumbai suburban": "bombay mumbai",
  kolkata: "calcutta",
  chennai: "madras",
  "prayagraj": "allahabad",
  "s.a.s nagar": "mohali",
};

const entry = (x) => {
  const place = `${x.d} ${x.s}`.toLowerCase();
  return {
    item: x,
    words: withJoinedInitials(words(x.n)),
    lower: x.n.toLowerCase(),
    acronym: (x.a || "").toLowerCase(),
    placeWords: words(`${place} ${PLACE_ALIASES[x.d.toLowerCase()] || ""}`),
  };
};

const load = () => {
  if (index) return index;
  const { items = [] } = JSON.parse(readFileSync(DATA_FILE, "utf8"));
  index = items.map(entry);
  return index;
};

export const toPublic = (x) => ({
  id: x.id,
  name: x.n,
  district: x.d,
  state: x.s,
  type: x.t === "U" ? "University" : "College",
});

/** search("gl bajaj greater noida", { state: "Uttar Pradesh", limit: 20 }) */
export const searchColleges = (q, { state = "", limit = 20 } = {}) => {
  const tokens = words(q);
  if (!tokens.length) return [];
  const st = String(state).toLowerCase();
  const query = tokens.join(" ");
  const results = [];
  for (const e of load()) {
    if (st && e.item.s.toLowerCase() !== st) continue;
    // every typed word must start a word of the name or place, or be the short form
    const ok = tokens.every(
      (t) => t === e.acronym || e.words.some((w) => w.startsWith(t)) || e.placeWords.some((w) => w.startsWith(t))
    );
    if (!ok) continue;
    let score = 0;
    if (tokens.length === 1 && tokens[0] === e.acronym) score += 50;
    if (e.lower.startsWith(query)) score += 30;
    score += tokens.filter((t) => e.words.some((w) => w.startsWith(t))).length * 5;
    if (e.item.t === "U") score += 8;
    score -= e.item.n.length / 40;
    results.push({ score, item: e.item });
  }
  results.sort((a, b) => b.score - a.score);
  return results.slice(0, Math.min(Math.max(limit, 1), 50)).map((r) => toPublic(r.item));
};

export const listStates = () => [...new Set(load().map((e) => e.item.s).filter(Boolean))].sort();

export const _setIndexForTests = (items) => {
  index = null;
  index = items.map(entry);
};

// ---- Which state is a city / district / college in? (for the "State" filter)
const EXTRA_PLACES = {
  noida: "Uttar Pradesh", "greater noida": "Uttar Pradesh", gurgaon: "Haryana", gurugram: "Haryana",
  bangalore: "Karnataka", bengaluru: "Karnataka", bombay: "Maharashtra", calcutta: "West Bengal",
  madras: "Tamil Nadu", "new delhi": "Delhi", delhi: "Delhi", mohali: "Punjab", allahabad: "Uttar Pradesh",
};
let placeMap = null;
const getPlaceMap = () => {
  if (placeMap) return placeMap;
  const seen = new Map();
  for (const e of load()) {
    const d = e.item.d.toLowerCase().trim();
    if (!d) continue;
    if (!seen.has(d)) seen.set(d, new Set());
    seen.get(d).add(e.item.s);
  }
  placeMap = new Map(Object.entries(EXTRA_PLACES));
  for (const [d, states] of seen) if (states.size === 1 && !placeMap.has(d)) placeMap.set(d, [...states][0]);
  return placeMap;
};

/** stateOf("Ghaziabad") -> "Uttar Pradesh"; works for district, city or a college name. */
export const stateOf = (text) => {
  const t = String(text || "").toLowerCase().replace(/[^a-z0-9 ,]/g, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  const places = getPlaceMap();
  if (places.has(t)) return places.get(t);
  for (const part of t.split(/[ ,]+/).reverse()) if (part.length > 3 && places.has(part)) return places.get(part);
  for (const [p, s] of places) if (p.length > 4 && t.includes(p)) return s;
  // a one-word college name ("Amity", "gnit") has many campuses - don't guess
  if (t.split(" ").length < 2) return null;
  const [top] = searchColleges(t, { limit: 1 });
  return top ? top.state : null;
};
