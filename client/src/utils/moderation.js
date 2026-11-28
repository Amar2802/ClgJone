// Public Chat moderation (website only).
// Blocks a message before it is sent if it contains abusive words
// (English + common Hindi/Hinglish), including tricks like "f*u*c*k",
// "fuuuck" or "b1tch".

const BLOCKED_WORDS = [
  // English
  "fuck", "fucker", "fucking", "motherfucker", "shit", "bullshit", "bitch", "bastard",
  "asshole", "dick", "dickhead", "cunt", "pussy", "slut", "whore", "nigger", "nigga",
  "faggot", "retard", "rape", "rapist", "porn", "nude", "nudes", "boobs", "cock", "wanker",
  "kill yourself", "kys",
  // Hindi / Hinglish
  "madarchod", "maderchod", "mc", "bhenchod", "behenchod", "bhanchod", "bc", "chutiya",
  "chutiye", "chut", "gaand", "gand", "gandu", "lund", "lauda", "lavda", "loda", "lodu",
  "randi", "harami", "haramkhor", "kutta", "kutti", "kamina", "kamine", "bhosdi",
  "bhosdike", "bhosda", "jhaat", "jhatu", "tatti", "suar", "chodu", "chod",
];

// Short words are only matched as whole words (so "class" or "mcq" are fine)
const WHOLE_WORD_ONLY = new Set([
  "mc", "bc", "chut", "gand", "chod", "dick", "cock", "kys", "suar", "loda", "lodu",
  "rape", "rapist", "randi", "tatti", "lund", "kutta", "kutti", "porn",
]);

const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[013457@$!]/g, (c) => LEET[c] || c)
    .replace(/(.)\1{2,}/g, "$1$1"); // "fuuuuck" -> "fuuck"

const squash = (s) => s.replace(/[^a-z]/g, "").replace(/(.)\1+/g, "$1");

/**
 * Returns { ok: true } or { ok: false, reason } for a Public Chat message.
 */
export const checkPublicMessage = (text = "") => {
  const raw = String(text || "");
  if (!raw.trim()) return { ok: true };
  if (raw.length > 1000) return { ok: false, reason: "Message is too long (max 1000 characters)." };

  const norm = normalize(raw);
  const words = norm.split(/[^a-z]+/).filter(Boolean);
  const wordSet = new Set(words.map((w) => w.replace(/(.)\1+/g, "$1")));
  const squashedAll = squash(norm);
  // "f*u*c*k" / "f u c k" -> groups of single letters joined back together: "fuck"
  const spelledOut = [];
  let run = "";
  for (const w of words) {
    if (w.length === 1) run += w;
    else {
      if (run.length > 1) spelledOut.push(run);
      run = "";
    }
  }
  if (run.length > 1) spelledOut.push(run);
  words.push(...spelledOut);
  spelledOut.forEach((s) => wordSet.add(s.replace(/(.)\1+/g, "$1")));

  for (const bad of BLOCKED_WORDS) {
    const badSquashed = squash(bad);
    if (bad.includes(" ")) {
      if (norm.replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").includes(bad)) return blocked();
      continue;
    }
    if (WHOLE_WORD_ONLY.has(bad)) {
      if (wordSet.has(badSquashed)) return blocked();
      continue;
    }
    // Inside a word, or spelled with separators ("f.u.c.k", "f u c k")
    if (words.some((w) => squash(w).includes(badSquashed))) return blocked();
    if (badSquashed.length >= 5 && squashedAll.includes(badSquashed)) return blocked();
  }
  return { ok: true };
};

const blocked = () => ({
  ok: false,
  reason: "Your message has words that aren't allowed in Public Chat. Please keep it respectful.",
});

// Minimum gap between two Public Chat messages
export const PUBLIC_CHAT_COOLDOWN_MS = 2000;
