// Tools Flux AI can call, so answers come from real data instead of guesses.
// All free, no API keys: OpenStreetMap (Nominatim + Overpass), our own
// Firestore notes, roadmap.sh, official docs, and the live events feed.
import { getFirestoreDb } from "../config/firebaseAdmin.js";
import { getLiveEvents } from "./liveEventsService.js";
import logger from "../utils/logger.js";

const UA = "ClgJoneFluxAI/1.0 (+https://clgjone-web.vercel.app)";
const TIMEOUT_MS = 20000;

const fetchWithTimeout = async (url, options = {}, timeoutMs = TIMEOUT_MS) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, headers: { "User-Agent": UA, ...(options.headers || {}) }, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

// ---------------------------------------------------------------- hostels ---
const distanceKm = (a, b) => {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

export const geocodePlace = async (place) => {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(place)}`;
  const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const [hit] = await res.json();
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon), label: hit.display_name } : null;
};

export const buildHostelQuery = (lat, lon, radiusM) => `[out:json][timeout:25];
(
  nwr["tourism"~"^(hostel|guest_house)$"](around:${radiusM},${lat},${lon});
  nwr["amenity"="dormitory"](around:${radiusM},${lat},${lon});
  nwr["building"="dormitory"](around:${radiusM},${lat},${lon});
  nwr["name"~"(^| )PG( |$)|paying guest|hostel",i](around:${radiusM},${lat},${lon});
);
out center 60;`;

export const shapeHostels = (elements, origin, limit = 10) => {
  const seen = new Set();
  return (elements || [])
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      const t = el.tags || {};
      if (!t.name || lat == null || lon == null || t.highway || t.landuse) return null;
      const key = `${t.name.toLowerCase()}|${lat.toFixed(3)}`;
      if (seen.has(key)) return null;
      seen.add(key);
      const address = [t["addr:housenumber"], t["addr:street"], t["addr:suburb"], t["addr:city"]].filter(Boolean).join(", ");
      return {
        name: t.name,
        type: t.tourism || t.amenity || t.building || "hostel/PG",
        distanceKm: Math.round(distanceKm(origin, { lat, lon }) * 10) / 10,
        address: address || el.address || null,
        phone: t.phone || t["contact:phone"] || null,
        website: t.website || t["contact:website"] || null,
        mapLink: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fast search: OpenStreetMap place search (Nominatim) for hostel / PG near the spot.
// Nominatim's free policy allows 1 request per second, so the queries are spaced out.
const nominatimNearby = async (origin, radiusM) => {
  const d = radiusM / 111000; // degrees, roughly
  const viewbox = `${origin.lon - d},${origin.lat + d},${origin.lon + d},${origin.lat - d}`;
  const found = [];
  for (const [i, q] of ["hostel", "PG", "paying guest"].entries()) {
    if (i > 0) await sleep(1100);
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=25&bounded=1&viewbox=${viewbox}&q=${encodeURIComponent(q)}`;
    const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!res.ok) continue;
    const list = await res.json();
    // Skip roads, paths, areas etc. that just have "hostel" in their name
    const SKIP = ["highway", "landuse", "boundary", "place", "natural", "waterway", "railway"];
    list.filter((x) => !SKIP.includes(x.category)).forEach((x) =>
      found.push({
        lat: Number(x.lat),
        lon: Number(x.lon),
        tags: { name: x.name, tourism: x.category === "tourism" ? x.type : undefined, amenity: x.category === "amenity" ? x.type : undefined },
        address: String(x.display_name || "").split(",").slice(1, 4).join(",").trim(),
      })
    );
  }
  return found;
};

// Slower backup: Overpass map query (public servers can be busy)
const OVERPASS_SERVERS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const overpassNearby = async (origin, radiusM) => {
  for (const server of OVERPASS_SERVERS) {
    try {
      const res = await fetchWithTimeout(server, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(buildHostelQuery(origin.lat, origin.lon, radiusM))}`,
      }, 12000);
      if (!res.ok) continue;
      const data = await res.json();
      return data.elements || [];
    } catch (e) {
      logger.warn(`Overpass ${server} failed: ${e.message}`);
    }
  }
  return [];
};

const findNearbyHostels = async ({ place, radius_km }, ctx) => {
  let origin = null;
  let originLabel = "your current location";
  if (place) {
    origin = await geocodePlace(place);
    if (!origin) return { error: `Couldn't find "${place}" on the map. Ask for a more specific area or college name.` };
    originLabel = origin.label;
    await sleep(1100);
  } else if (ctx?.location?.lat != null && ctx?.location?.lon != null) {
    origin = { lat: Number(ctx.location.lat), lon: Number(ctx.location.lon) };
  } else {
    return { error: "No location available. Ask the student for their area, city or college name." };
  }
  const radiusM = Math.min(Math.max(Number(radius_km) || 3, 1), 10) * 1000;

  let elements = await nominatimNearby(origin, radiusM);
  if (shapeHostels(elements, origin).length < 3) {
    elements = [...elements, ...(await overpassNearby(origin, radiusM))];
  }
  const hostels = shapeHostels(elements, origin).filter((h) => h.distanceKm <= radiusM / 1000 + 0.5);
  return {
    searchedAround: originLabel,
    radiusKm: radiusM / 1000,
    count: hostels.length,
    hostels,
    moreOnMap: `https://www.google.com/maps/search/hostel+PG/@${origin.lat},${origin.lon},15z`,
    note: "From OpenStreetMap - many PGs are not listed there, so also check the map link.",
  };
};

// ------------------------------------------------------------- AKTU notes ---
const normalize = (s) => String(s || "").toLowerCase().replace(/\s+/g, "");

const findAktuNotes = async ({ subject_code, subject_name }) => {
  const code = normalize(subject_code);
  const name = String(subject_name || "").toLowerCase().trim();
  const results = [];
  try {
    const db = getFirestoreDb();
    const snap = await db.collection("community_content").where("isPublic", "==", true).limit(300).get();
    snap.docs.forEach((doc) => {
      const d = doc.data();
      if (d.isApproved === false || d.isActive === false) return;
      const hay = [d.title, d.subject, d.description, ...(d.tags || [])].join(" ");
      const matches = (code && normalize(hay).includes(code)) || (name && hay.toLowerCase().includes(name));
      if (!matches) return;
      results.push({
        title: d.title,
        subject: d.subject || null,
        uploadedBy: d.authorName || "A student",
        type: d.contentType || "note",
        link: Array.isArray(d.fileUrls) && d.fileUrls[0] ? d.fileUrls[0] : null,
      });
    });
  } catch (e) {
    logger.warn(`Flux notes search failed: ${e.message}`);
  }
  const query = [subject_code, subject_name, "AKTU"].filter(Boolean).join(" ");
  return {
    notesUploadedOnClgJone: results.slice(0, 8),
    count: results.length,
    officialAktuSite: "https://aktu.ac.in",
    searchSyllabus: `https://www.google.com/search?q=${encodeURIComponent(`${query} syllabus pdf site:aktu.ac.in`)}`,
    searchNotes: `https://www.google.com/search?q=${encodeURIComponent(`${query} notes pdf`)}`,
    tip: "Students can upload notes in the ClgJone app so others can find them here.",
  };
};

// --------------------------------------------------------------- roadmaps ---
// Slugs checked on roadmap.sh/roadmaps (Nov 2026)
export const ROADMAPS = {
  frontend: ["frontend", "front end", "web design", "html", "css"],
  backend: ["backend", "back end", "server side", "api"],
  "full-stack": ["full stack", "fullstack", "mern", "mean"],
  devops: ["devops", "ci/cd", "cicd"],
  android: ["android", "kotlin app"],
  flutter: ["flutter", "dart"],
  react: ["react", "reactjs", "react.js"],
  nodejs: ["node", "nodejs", "node.js", "express"],
  python: ["python"],
  java: ["java"],
  javascript: ["javascript", "js"],
  typescript: ["typescript", "ts"],
  golang: ["go", "golang"],
  "datastructures-and-algorithms": ["dsa", "data structures", "algorithms", "data structure"],
  "ai-data-scientist": ["data scientist", "data science", "ai", "artificial intelligence"],
  "machine-learning": ["machine learning", "ml", "deep learning"],
  "cyber-security": ["cyber security", "cybersecurity", "security", "ethical hacking", "hacking"],
  sql: ["sql", "database", "dbms", "mysql", "postgres"],
  "system-design": ["system design", "hld", "lld"],
  "git-github": ["git", "github"],
  docker: ["docker", "containers"],
  kubernetes: ["kubernetes", "k8s"],
  aws: ["aws", "amazon web services", "cloud"],
  "spring-boot": ["spring", "spring boot", "springboot"],
  mlops: ["mlops"],
  "prompt-engineering": ["prompt engineering", "prompting", "llm", "genai", "generative ai"],
  "computer-science": ["computer science", "cs fundamentals", "cs"],
  "ux-design": ["ux", "ui/ux", "ui ux", "design"],
  "game-developer": ["game", "game dev", "game development", "unity"],
  blockchain: ["blockchain", "web3", "crypto"],
  qa: ["qa", "testing", "software testing", "tester"],
  "product-manager": ["product manager", "product management", "pm"],
};

export const findRoadmap = ({ topic }) => {
  const t = String(topic || "").toLowerCase().trim();
  let best = null;
  for (const [slug, words] of Object.entries(ROADMAPS)) {
    for (const w of [slug.replace(/-/g, " "), ...words]) {
      const hit = t === w || new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^a-z]|$)`).test(t);
      if (hit && (!best || w.length > best.len)) best = { slug, len: w.length };
    }
  }
  if (!best) {
    return {
      found: false,
      allRoadmaps: "https://roadmap.sh/roadmaps",
      available: Object.keys(ROADMAPS),
    };
  }
  return { found: true, roadmap: `https://roadmap.sh/${best.slug}`, slug: best.slug, allRoadmaps: "https://roadmap.sh/roadmaps" };
};

// ------------------------------------------------------------ official docs ---
export const DOCS = {
  react: { name: "React", url: "https://react.dev/learn" },
  flutter: { name: "Flutter", url: "https://docs.flutter.dev" },
  dart: { name: "Dart", url: "https://dart.dev/guides" },
  python: { name: "Python", url: "https://docs.python.org/3/" },
  java: { name: "Java", url: "https://docs.oracle.com/en/java/" },
  javascript: { name: "JavaScript (MDN)", url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript" },
  html: { name: "HTML (MDN)", url: "https://developer.mozilla.org/en-US/docs/Web/HTML" },
  css: { name: "CSS (MDN)", url: "https://developer.mozilla.org/en-US/docs/Web/CSS" },
  typescript: { name: "TypeScript", url: "https://www.typescriptlang.org/docs/" },
  node: { name: "Node.js", url: "https://nodejs.org/docs/latest/api/" },
  express: { name: "Express", url: "https://expressjs.com/" },
  firebase: { name: "Firebase", url: "https://firebase.google.com/docs" },
  kotlin: { name: "Kotlin", url: "https://kotlinlang.org/docs/home.html" },
  android: { name: "Android", url: "https://developer.android.com/develop" },
  c: { name: "C (cppreference)", url: "https://en.cppreference.com/w/c" },
  "c++": { name: "C++ (cppreference)", url: "https://en.cppreference.com/w/cpp" },
  git: { name: "Git", url: "https://git-scm.com/doc" },
  docker: { name: "Docker", url: "https://docs.docker.com/" },
  kubernetes: { name: "Kubernetes", url: "https://kubernetes.io/docs/home/" },
  tailwind: { name: "Tailwind CSS", url: "https://tailwindcss.com/docs" },
  mongodb: { name: "MongoDB", url: "https://www.mongodb.com/docs/" },
  postgresql: { name: "PostgreSQL", url: "https://www.postgresql.org/docs/" },
  mysql: { name: "MySQL", url: "https://dev.mysql.com/doc/" },
  django: { name: "Django", url: "https://docs.djangoproject.com/" },
  flask: { name: "Flask", url: "https://flask.palletsprojects.com/" },
  spring: { name: "Spring Boot", url: "https://docs.spring.io/spring-boot/" },
  numpy: { name: "NumPy", url: "https://numpy.org/doc/stable/" },
  pandas: { name: "pandas", url: "https://pandas.pydata.org/docs/" },
  tensorflow: { name: "TensorFlow", url: "https://www.tensorflow.org/api_docs" },
  pytorch: { name: "PyTorch", url: "https://pytorch.org/docs/stable/index.html" },
  nextjs: { name: "Next.js", url: "https://nextjs.org/docs" },
  vue: { name: "Vue.js", url: "https://vuejs.org/guide/introduction.html" },
  angular: { name: "Angular", url: "https://angular.dev/overview" },
  go: { name: "Go", url: "https://go.dev/doc/" },
  rust: { name: "Rust", url: "https://doc.rust-lang.org/book/" },
  linux: { name: "Linux man pages", url: "https://man7.org/linux/man-pages/" },
};
const DOC_ALIASES = {
  reactjs: "react", "react.js": "react", js: "javascript", ts: "typescript", nodejs: "node", "node.js": "node",
  cpp: "c++", "spring boot": "spring", springboot: "spring", next: "nextjs", "next.js": "nextjs", golang: "go",
  postgres: "postgresql", tailwindcss: "tailwind", torch: "pytorch", tf: "tensorflow",
};

export const findDocs = ({ technology }) => {
  const t = String(technology || "").toLowerCase().trim();
  const words = t.split(/[^a-z0-9+.#]+/).filter(Boolean);
  const key = DOCS[t]
    ? t
    : DOC_ALIASES[t] || words.map((w) => (DOCS[w] ? w : DOC_ALIASES[w])).find(Boolean);
  if (!key) {
    return { found: false, searchOfficialDocs: `https://www.google.com/search?q=${encodeURIComponent(`${technology} official documentation`)}` };
  }
  return { found: true, ...DOCS[key] };
};

// ------------------------------------------------------------ live events ---
const findEvents = async ({ category, state, keyword }) => {
  const { events } = await getLiveEvents();
  const cat = String(category || "").toLowerCase();
  const st = String(state || "").toLowerCase();
  const kw = String(keyword || "").toLowerCase();
  const list = events
    .filter((e) => !cat || e.category.toLowerCase().includes(cat.replace(/s$/, "")))
    .filter((e) => !st || (st.includes("online") ? e.mode === "online" : `${e.state} ${e.city}`.toLowerCase().includes(st)))
    .filter((e) => !kw || `${e.title} ${e.organizer} ${e.tags.join(" ")}`.toLowerCase().includes(kw))
    .slice(0, 8)
    .map((e) => ({
      title: e.title,
      by: e.organizer,
      type: e.category,
      where: e.mode === "online" ? "Online" : [e.city, e.state].filter(Boolean).join(", "),
      deadline: e.deadline ? e.deadline.slice(0, 10) : null,
      prize: e.prize || null,
      register: e.url,
    }));
  return { count: list.length, events: list, seeAll: "Events section in the ClgJone app" };
};

// ------------------------------------------------------------ declarations ---
export const TOOL_DECLARATIONS = [
  {
    name: "find_nearby_hostels",
    description:
      "Find hostels, PGs and guest houses near a place in India using OpenStreetMap. Leave 'place' empty to search around the student's current location (if they shared it).",
    parameters: {
      type: "object",
      properties: {
        place: { type: "string", description: "Area, city or college name, e.g. 'Knowledge Park 3, Greater Noida'. Empty = student's location." },
        radius_km: { type: "number", description: "Search radius in km (1-10, default 3)." },
      },
    },
  },
  {
    name: "find_aktu_notes",
    description: "Find notes for an AKTU subject: notes uploaded by students in ClgJone, plus syllabus and notes search links.",
    parameters: {
      type: "object",
      properties: {
        subject_code: { type: "string", description: "AKTU subject code, e.g. KCS501 or BCS302." },
        subject_name: { type: "string", description: "Subject name, e.g. Database Management System." },
      },
    },
  },
  {
    name: "get_roadmap",
    description: "Get the roadmap.sh learning roadmap link for a career path or technology.",
    parameters: {
      type: "object",
      properties: { topic: { type: "string", description: "e.g. frontend, DSA, data science, flutter, devops" } },
      required: ["topic"],
    },
  },
  {
    name: "get_official_docs",
    description: "Get the official documentation link for a programming language, framework or tool.",
    parameters: {
      type: "object",
      properties: { technology: { type: "string", description: "e.g. react, python, flutter, docker" } },
      required: ["technology"],
    },
  },
  {
    name: "find_live_events",
    description: "Find live college events in India (hackathons, competitions, quizzes, workshops, coding contests) from Unstop, Devpost and Codeforces.",
    parameters: {
      type: "object",
      properties: {
        category: { type: "string", description: "Hackathon, Competition, Quiz, Workshop or Coding Contest" },
        state: { type: "string", description: "Indian state or city, or 'online'" },
        keyword: { type: "string", description: "Topic to search for, e.g. AI, finance" },
      },
    },
  },
];

const HANDLERS = {
  find_nearby_hostels: findNearbyHostels,
  find_aktu_notes: findAktuNotes,
  get_roadmap: findRoadmap,
  get_official_docs: findDocs,
  find_live_events: findEvents,
};

export const runTool = async (name, args, ctx) => {
  const fn = HANDLERS[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  try {
    return await fn(args || {}, ctx);
  } catch (e) {
    logger.warn(`Flux tool ${name} failed: ${e.message}`);
    return { error: `The ${name.replace(/_/g, " ")} lookup failed right now. Try again in a bit.` };
  }
};
