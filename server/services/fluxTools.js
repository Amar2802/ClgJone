// Tools Flux AI can call, so answers come from real data instead of guesses.
// All free, no API keys: OpenStreetMap (Nominatim + Overpass), our own
// Firestore data, roadmap.sh, official docs, and the live events feed.
import { getFirestoreDb } from "../config/firebaseAdmin.js";
import { getLiveEvents } from "./liveEventsService.js";
import { docToObj, sanitizePublicUser, batchGetUsersMap } from "../utils/firestoreHelpers.js";
import { calculateCompatibility, parseBudgetRange } from "./compatibilityService.js";
import { calculateCompletion } from "../controllers/profileController.js";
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

const nominatimNearby = async (origin, radiusM) => {
  const d = radiusM / 111000;
  const viewbox = `${origin.lon - d},${origin.lat + d},${origin.lon + d},${origin.lat - d}`;
  const found = [];
  for (const [i, q] of ["hostel", "PG", "paying guest"].entries()) {
    if (i > 0) await sleep(1100);
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=25&bounded=1&viewbox=${viewbox}&q=${encodeURIComponent(q)}`;
    const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!res.ok) continue;
    const list = await res.json();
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
  } else if (ctx?.user?.profile?.college) {
    origin = await geocodePlace(ctx.user.profile.college);
    if (origin) originLabel = origin.label;
  }
  if (!origin) {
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

// -------------------------------------------------- ClgJone Campus & Roommate Tools ---

const requireUser = (ctx) => {
  if (!ctx?.user?.uid) {
    throw new Error("Authentication required for personalized campus data.");
  }
  return ctx.user;
};

const loadVisibleCandidates = async (currentUser, db) => {
  const myUid = currentUser.uid;
  const blocked = new Set(Array.isArray(currentUser.blockedUsers) ? currentUser.blockedUsers : []);

  const [usersSnap, roommatesSnap] = await Promise.all([
    db.collection("users").limit(200).get(),
    db.collection("roommate_profiles").limit(200).get().catch(() => ({ docs: [] })),
  ]);

  const map = new Map();
  usersSnap.docs.forEach((doc) => {
    if (doc.id === myUid || blocked.has(doc.id)) return;
    const raw = docToObj(doc);
    if (raw.privacySettings?.publicProfileVisibility === false) return;
    if (Array.isArray(raw.blockedUsers) && raw.blockedUsers.includes(myUid)) return;
    map.set(doc.id, sanitizePublicUser(raw));
  });

  (roommatesSnap.docs || []).forEach((doc) => {
    const fr = docToObj(doc);
    const id = fr.userId || doc.id;
    if (!id || id === myUid || blocked.has(id)) return;
    if (fr.lookingForRoommate === false) return;
    const existing = map.get(id);
    if (existing) {
      map.set(id, {
        ...existing,
        budgetMin: fr.budgetMin ?? existing.budgetMin,
        budgetMax: fr.budgetMax ?? existing.budgetMax,
        preferences: {
          ...existing.preferences,
          sleepSchedule: fr.sleepSchedule || existing.preferences?.sleepSchedule,
          cleanlinessLevel: fr.cleanlinessLevel ? String(fr.cleanlinessLevel) : existing.preferences?.cleanlinessLevel,
          smokingPreference: fr.smoking || existing.preferences?.smokingPreference,
          drinkingPreference: fr.drinking || existing.preferences?.drinkingPreference,
          budgetRange: fr.budgetMax ? `₹${fr.budgetMin || 0} - ₹${fr.budgetMax}` : existing.preferences?.budgetRange,
          preferredLocation: fr.area || fr.city || existing.preferences?.preferredLocation,
        },
      });
    } else {
      map.set(id, {
        uid: id,
        _id: id,
        id,
        name: fr.userName || "Student",
        profileImage: fr.userAvatarUrl || "",
        verificationStatus: fr.userVerificationStatus || "unverified",
        budgetMin: fr.budgetMin,
        budgetMax: fr.budgetMax,
        profile: { college: fr.userCollege || "", course: fr.course || "", year: fr.year || "" },
        preferences: {
          sleepSchedule: fr.sleepSchedule || "",
          cleanlinessLevel: fr.cleanlinessLevel ? String(fr.cleanlinessLevel) : "",
          smokingPreference: fr.smoking || "",
          drinkingPreference: fr.drinking || "",
          budgetRange: fr.budgetMax ? `₹${fr.budgetMin || 0} - ₹${fr.budgetMax}` : "",
          preferredLocation: fr.area || fr.city || "",
        },
        interests: Array.isArray(fr.interestTags) ? fr.interestTags : [],
      });
    }
  });

  return Array.from(map.values());
};

const toRoommateCard = (candidate, compat) => ({
  uid: candidate.uid || candidate._id,
  name: candidate.name || "Student",
  profileImage: candidate.profileImage || candidate.photoURL || "",
  college: candidate.profile?.college || candidate.college || "",
  course: candidate.profile?.course || "",
  year: candidate.profile?.year || "",
  compatibilityScore: compat.score,
  verified: candidate.verificationStatus === "verified",
  matchingTraits: compat.matchingTraits.slice(0, 4),
  potentialConflicts: compat.potentialConflicts.slice(0, 3),
  budgetRange: candidate.preferences?.budgetRange || "",
  sleepSchedule: candidate.preferences?.sleepSchedule || "",
  cleanlinessLevel: candidate.preferences?.cleanlinessLevel || "",
  preferredLocation: candidate.preferences?.preferredLocation || "",
});

export const findCompatibleRoommates = async (args = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const candidates = await loadVisibleCandidates(me, db);

  const maxBudget = args.max_budget ? Number(args.max_budget) : null;
  const minBudget = args.min_budget ? Number(args.min_budget) : null;
  const collegeFilter = String(args.college || "").trim().toLowerCase();
  const sleepFilter = String(args.sleep_schedule || "").trim().toLowerCase();
  const cleanFilter = String(args.cleanliness || "").trim().toLowerCase();
  const dietaryFilter = String(args.dietary_preference || "").trim().toLowerCase();
  const verifiedOnly = Boolean(args.verified_only);
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);

  const filtered = candidates
    .filter((c) => {
      if (verifiedOnly && c.verificationStatus !== "verified") return false;
      if (collegeFilter) {
        const col = (c.profile?.college || c.college || "").toLowerCase();
        if (!col.includes(collegeFilter)) return false;
      }
      if (sleepFilter) {
        const s = (c.preferences?.sleepSchedule || c.profile?.sleep_schedule || "").toLowerCase();
        if (!s.includes(sleepFilter)) return false;
      }
      if (cleanFilter) {
        const cl = (c.preferences?.cleanlinessLevel || c.profile?.cleanliness || "").toLowerCase();
        if (!cl.includes(cleanFilter)) return false;
      }
      if (dietaryFilter) {
        const d = (c.preferences?.dietaryPreference || c.profile?.dietaryPreference || c.bio || "").toLowerCase();
        if (!d.includes(dietaryFilter)) return false;
      }
      if (maxBudget || minBudget) {
        const range = parseBudgetRange(c);
        if (!range) return false;
        if (maxBudget && range[0] > maxBudget) return false;
        if (minBudget && range[1] < minBudget) return false;
      }
      return true;
    })
    .map((c) => {
      const compat = calculateCompatibility(me, c);
      return { candidate: c, compat };
    })
    .sort((a, b) => b.compat.score - a.compat.score)
    .slice(0, limit);

  const cards = filtered.map(({ candidate, compat }) => toRoommateCard(candidate, compat));
  return {
    count: cards.length,
    roommateCards: cards,
    note: cards.length === 0 ? "No exact matches found with these filters. Suggest relaxing one filter." : undefined,
  };
};

export const explainRoommateCompatibility = async ({ target_user_id, target_name } = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  let target = null;

  if (target_user_id) {
    const doc = await db.collection("users").doc(String(target_user_id)).get();
    if (doc.exists) {
      const raw = docToObj(doc);
      if (raw.privacySettings?.publicProfileVisibility !== false) {
        target = sanitizePublicUser(raw);
      }
    }
  } else if (target_name) {
    const candidates = await loadVisibleCandidates(me, db);
    const q = String(target_name).toLowerCase().trim();
    target = candidates.find((c) => (c.name || "").toLowerCase().includes(q)) || null;
  }

  if (!target) {
    return { found: false, error: "Could not find that student profile or it is private." };
  }

  const compat = calculateCompatibility(me, target);
  return {
    found: true,
    roommateCards: [toRoommateCard(target, compat)],
    ...compat,
  };
};

export const compareRoommates = async ({ user_ids } = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const ids =
    Array.isArray(user_ids) && user_ids.length > 0
      ? user_ids.slice(0, 5)
      : Array.isArray(me.savedProfiles)
      ? me.savedProfiles.slice(0, 5)
      : [];

  if (ids.length === 0) {
    return { count: 0, roommateCards: [], note: "No saved profiles or student IDs provided to compare." };
  }

  const usersMap = await batchGetUsersMap(ids, db);
  const cards = [];
  for (const id of ids) {
    const u = usersMap.get(id);
    if (!u || u.privacySettings?.publicProfileVisibility === false) continue;
    const pub = sanitizePublicUser(u);
    const compat = calculateCompatibility(me, pub);
    cards.push(toRoommateCard(pub, compat));
  }
  cards.sort((a, b) => b.compatibilityScore - a.compatibilityScore);
  return { count: cards.length, roommateCards: cards };
};

export const searchStudents = async ({ query, college, course, year, skill } = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const candidates = await loadVisibleCandidates(me, db);

  const q = String(query || "").toLowerCase().trim();
  const col = String(college || "").toLowerCase().trim();
  const crs = String(course || "").toLowerCase().trim();
  const yr = String(year || "").toLowerCase().trim();
  const sk = String(skill || "").toLowerCase().trim();

  const matches = candidates
    .filter((u) => {
      const name = (u.name || "").toLowerCase();
      const uCol = (u.profile?.college || u.college || "").toLowerCase();
      const uCrs = (u.profile?.course || "").toLowerCase();
      const uYr = String(u.profile?.year || "").toLowerCase();
      const uSkills = [...(u.skills || []), ...(u.interests || [])].join(" ").toLowerCase();

      if (q && !name.includes(q) && !uCol.includes(q) && !uCrs.includes(q) && !uSkills.includes(q)) return false;
      if (col && !uCol.includes(col)) return false;
      if (crs && !uCrs.includes(crs)) return false;
      if (yr && !uYr.includes(yr)) return false;
      if (sk && !uSkills.includes(sk)) return false;
      return true;
    })
    .slice(0, 8)
    .map((u) => ({
      uid: u.uid,
      name: u.name,
      college: u.profile?.college || "",
      course: u.profile?.course || "",
      year: u.profile?.year || "",
      verified: u.verificationStatus === "verified",
      interests: (u.interests || []).slice(0, 5),
    }));

  return { count: matches.length, students: matches };
};

export const searchCommunities = async ({ keyword, category, based_on_interests } = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const snap = await db.collection("communities").limit(100).get();
  const kw = String(keyword || "").toLowerCase().trim();
  const cat = String(category || "").toLowerCase().trim();
  const myInterests = (me.interests || []).map((i) => String(i).toLowerCase());

  const list = snap.docs
    .map(docToObj)
    .filter((c) => {
      const hay = `${c.name || ""} ${c.description || ""} ${c.category || ""}`.toLowerCase();
      if (kw && !hay.includes(kw)) return false;
      if (cat && !(c.category || "").toLowerCase().includes(cat)) return false;
      if (based_on_interests && myInterests.length > 0) {
        return myInterests.some((i) => hay.includes(i));
      }
      return true;
    })
    .slice(0, 8)
    .map((c) => ({
      id: c._id,
      name: c.name,
      category: c.category || "General",
      description: (c.description || "").slice(0, 140),
      memberCount: Array.isArray(c.members) ? c.members.length : 0,
      isMember: Array.isArray(c.members) && c.members.includes(me.uid),
    }));

  return { count: list.length, communities: list };
};

export const getUpcomingEvents = async ({ college_only } = {}, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const myCollege = me.profile?.college || "";
  const now = Date.now();

  let snap;
  if (college_only && myCollege) {
    snap = await db.collection("events").where("college", "==", myCollege).limit(30).get();
  } else {
    snap = await db.collection("events").limit(30).get();
  }

  const campusEvents = snap.docs
    .map(docToObj)
    .filter((e) => !e.date || new Date(e.date).getTime() >= now - 24 * 60 * 60 * 1000)
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0))
    .slice(0, 8)
    .map((e) => ({
      id: e._id,
      title: e.title,
      college: e.college || "",
      date: e.date,
      location: e.location || "",
      attendeeCount: Array.isArray(e.attendees) ? e.attendees.length : 0,
      isRegistered: Array.isArray(e.attendees) && e.attendees.includes(me.uid),
    }));

  return { count: campusEvents.length, campusEvents };
};

export const getRegisteredEvents = async (_args, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();
  const snap = await db.collection("events").where("attendees", "array-contains", me.uid).limit(20).get();
  const events = snap.docs.map(docToObj).map((e) => ({
    id: e._id,
    title: e.title,
    date: e.date,
    location: e.location || "",
    college: e.college || "",
  }));
  return { count: events.length, registeredEvents: events };
};

export const getProfileCompletion = async (_args, ctx = {}) => {
  const me = requireUser(ctx);
  const completionPercentage = calculateCompletion(me);
  const missing = [];
  if (!me.profileImage) missing.push("Profile photo");
  if (!me.profile?.college) missing.push("College name");
  if (!me.profile?.course) missing.push("Course");
  if (!me.profile?.year) missing.push("Academic year");
  if (!me.bio) missing.push("Bio");
  if (!me.interests?.length) missing.push("Interests");
  if (!me.preferences?.budgetRange) missing.push("Roommate budget range");
  if (!me.preferences?.sleepSchedule) missing.push("Sleep schedule");
  if (!me.preferences?.cleanlinessLevel) missing.push("Cleanliness level");
  if (me.verificationStatus !== "verified") missing.push("Student verification");

  return {
    completionPercentage,
    verificationStatus: me.verificationStatus || "unverified",
    missingFields: missing,
    howToVerify: "Open Profile → Verify Student Account and submit your institutional .edu email or college ID card.",
  };
};

export const getPendingConnections = async (_args, ctx = {}) => {
  const me = requireUser(ctx);
  const db = getFirestoreDb();

  const [inSnap, outSnap] = await Promise.all([
    db.collection("connection_requests").where("toUserId", "==", me.uid).where("status", "==", "pending").get().catch(() => ({ docs: [] })),
    db.collection("connection_requests").where("fromUserId", "==", me.uid).where("status", "==", "pending").get().catch(() => ({ docs: [] })),
  ]);

  const incomingIds = inSnap.docs.map((d) => d.data()?.fromUserId).filter(Boolean);
  const outgoingIds = outSnap.docs.map((d) => d.data()?.toUserId).filter(Boolean);
  const usersMap = await batchGetUsersMap([...incomingIds, ...outgoingIds], db);

  return {
    incomingCount: incomingIds.length,
    outgoingCount: outgoingIds.length,
    incoming: incomingIds.map((uid) => {
      const u = usersMap.get(uid);
      return { uid, name: u?.name || "Student", college: u?.profile?.college || "" };
    }),
    outgoing: outgoingIds.map((uid) => {
      const u = usersMap.get(uid);
      return { uid, name: u?.name || "Student", college: u?.profile?.college || "" };
    }),
  };
};

export const getSavedProfiles = async (_args, ctx = {}) => {
  const me = requireUser(ctx);
  const savedIds = Array.isArray(me.savedProfiles) ? me.savedProfiles : [];
  if (savedIds.length === 0) return { count: 0, roommateCards: [] };

  const db = getFirestoreDb();
  const usersMap = await batchGetUsersMap(savedIds.slice(0, 15), db);
  const cards = [];
  for (const id of savedIds) {
    const u = usersMap.get(id);
    if (!u || u.privacySettings?.publicProfileVisibility === false) continue;
    const pub = sanitizePublicUser(u);
    cards.push(toRoommateCard(pub, calculateCompatibility(me, pub)));
  }
  return { count: cards.length, roommateCards: cards };
};

export const proposePlatformAction = async ({ action_type, target_id, label } = {}, ctx = {}) => {
  requireUser(ctx);
  const allowed = ["save_profile", "send_connection_request", "join_community", "rsvp_event"];
  if (!allowed.includes(action_type) || !target_id) {
    return { error: "Invalid action or target ID." };
  }
  return {
    requiresConfirmation: true,
    pendingAction: {
      actionType: action_type,
      targetId: String(target_id),
      label: String(label || action_type.replace(/_/g, " ")),
    },
    message: "Action prepared. The student must click Confirm before any data is changed.",
  };
};

// ------------------------------------------------------------ declarations ---
export const TOOL_DECLARATIONS = [
  {
    name: "find_nearby_hostels",
    description: "Find hostels, PGs and guest houses near a place in India using OpenStreetMap. Leave 'place' empty to search around the student's current location or college.",
    parameters: {
      type: "object",
      properties: {
        place: { type: "string", description: "Area, city or college name." },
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
  {
    name: "find_compatible_roommates",
    description: "Search real ClgJone students for compatible roommates using budget, college, sleep schedule, cleanliness, dietary preference, and verification filters.",
    parameters: {
      type: "object",
      properties: {
        max_budget: { type: "number", description: "Maximum monthly budget in INR, e.g. 7000" },
        min_budget: { type: "number", description: "Minimum monthly budget in INR" },
        college: { type: "string", description: "College name filter" },
        sleep_schedule: { type: "string", description: "early, night, or flexible" },
        cleanliness: { type: "string", description: "clean, moderate, or relaxed" },
        dietary_preference: { type: "string", description: "veg, non-veg, vegan, etc." },
        verified_only: { type: "boolean", description: "Only show verified students" },
        limit: { type: "number", description: "Number of results (1-10, default 5)" },
      },
    },
  },
  {
    name: "explain_roommate_compatibility",
    description: "Explain why the current user is compatible (or has potential conflicts) with a specific student.",
    parameters: {
      type: "object",
      properties: {
        target_user_id: { type: "string", description: "Target student UID" },
        target_name: { type: "string", description: "Target student name if UID is unknown" },
      },
    },
  },
  {
    name: "compare_roommates",
    description: "Compare the user's saved roommates or a list of student IDs side by side.",
    parameters: {
      type: "object",
      properties: {
        user_ids: { type: "array", items: { type: "string" }, description: "Optional list of student UIDs to compare" },
      },
    },
  },
  {
    name: "search_students",
    description: "Search ClgJone students by name, college, course, year, or skill.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
        college: { type: "string" },
        course: { type: "string" },
        year: { type: "string" },
        skill: { type: "string" },
      },
    },
  },
  {
    name: "search_communities",
    description: "Find ClgJone communities/clubs by keyword, category, or based on the user's interests.",
    parameters: {
      type: "object",
      properties: {
        keyword: { type: "string" },
        category: { type: "string" },
        based_on_interests: { type: "boolean" },
      },
    },
  },
  {
    name: "get_upcoming_events",
    description: "Get upcoming campus events registered on ClgJone.",
    parameters: {
      type: "object",
      properties: {
        college_only: { type: "boolean", description: "Filter to user's college" },
      },
    },
  },
  {
    name: "get_registered_events",
    description: "Get events the current user has registered/RSVP'd for.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_profile_completion",
    description: "Check the current user's profile completion percentage, missing fields, and verification status.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_pending_connections",
    description: "Get the user's pending incoming and outgoing connection requests.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "get_saved_profiles",
    description: "Get the student profiles saved/bookmarked by the current user.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "propose_platform_action",
    description: "Propose a platform action (save profile, send connection request, join community, RSVP event) for explicit user confirmation. Never mutates data directly.",
    parameters: {
      type: "object",
      properties: {
        action_type: { type: "string", enum: ["save_profile", "send_connection_request", "join_community", "rsvp_event"] },
        target_id: { type: "string" },
        label: { type: "string" },
      },
      required: ["action_type", "target_id", "label"],
    },
  },
];

export const PUBLIC_TOOL_DECLARATIONS = TOOL_DECLARATIONS.slice(0, 5);

const HANDLERS = {
  find_nearby_hostels: findNearbyHostels,
  find_aktu_notes: findAktuNotes,
  get_roadmap: findRoadmap,
  get_official_docs: findDocs,
  find_live_events: findEvents,
  find_compatible_roommates: findCompatibleRoommates,
  explain_roommate_compatibility: explainRoommateCompatibility,
  compare_roommates: compareRoommates,
  search_students: searchStudents,
  search_communities: searchCommunities,
  get_upcoming_events: getUpcomingEvents,
  get_registered_events: getRegisteredEvents,
  get_profile_completion: getProfileCompletion,
  get_pending_connections: getPendingConnections,
  get_saved_profiles: getSavedProfiles,
  propose_platform_action: proposePlatformAction,
};

export const runTool = async (name, args, ctx) => {
  const fn = HANDLERS[name];
  if (!fn) return { error: `Unknown tool ${name}` };
  try {
    return await fn(args || {}, ctx);
  } catch (e) {
    logger.warn(`Flux tool ${name} failed: ${e.message}`);
    return { error: `The ${name.replace(/_/g, " ")} lookup failed right now: ${e.message}` };
  }
};
