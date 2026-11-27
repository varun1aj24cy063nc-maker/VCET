import { ExtractedEntities, PreprocessedInput } from "./types.ts";

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
  "of", "in", "on", "at", "to", "for", "with", "by", "from", "as", "into",
  "and", "or", "but", "if", "so", "than", "that", "which", "who", "whom"
]);

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bwhat's\b/gi, "what is"],
  [/\blet's\b/gi, "let us"],
  [/\bisn't\b/gi, "is not"],
  [/\baren't\b/gi, "are not"],
  [/\bwasn't\b/gi, "was not"],
  [/\bdon't\b/gi, "do not"],
  [/\bdoesn't\b/gi, "does not"],
  [/\bdidn't\b/gi, "did not"],
  [/\bcan't\b/gi, "cannot"],
  [/\bwon't\b/gi, "will not"],
  [/\bi'm\b/gi, "i am"],
  [/\bi'd\b/gi, "i would"],
  [/\bi'll\b/gi, "i will"],
  [/\bit's\b/gi, "it is"],
];

const LEMMA_MAP: Record<string, string> = {
  booking: "book",
  booked: "book",
  books: "book",
  scheduling: "schedule",
  scheduled: "schedule",
  schedules: "schedule",
  comparing: "compare",
  compared: "compare",
  compares: "compare",
  sending: "send",
  sent: "send",
  sends: "send",
  deleting: "delete",
  deleted: "delete",
  deletes: "delete",
  updating: "update",
  updated: "update",
  updates: "update",
  checking: "check",
  checked: "check",
  checks: "check",
  running: "run",
  runs: "run",
  reserving: "reserve",
  reserved: "reserve",
  ordering: "order",
  ordered: "order",
  recommending: "recommend",
  recommended: "recommend",
  summarizing: "summarize",
  summarized: "summarize",
  translating: "translate",
  translated: "translate",
  explaining: "explain",
  explained: "explain",
  opportunities: "opportunity",
  meetings: "meeting",
  laptops: "laptop",
  tables: "table",
  files: "file",
  logs: "log",
  relatives: "relative",
  drones: "drone",
  engineers: "engineer",
  designers: "designer",
  managers: "manager",
  users: "user",
};

const POLITE_WRAPPERS = [
  /^(could you|can you|would you|will you)\s+(please\s+)?(tell me|explain|clarify|list|show me|help me|give me)/i,
  /^i was wondering if\b/i,
  /^please\s+(tell me|explain|list|summarize|compare|calculate|convert|define|show)/i,
  /^remind me in plain english\b/i,
];

const IMPERATIVE_STARTERS = new Set([
  "book", "schedule", "send", "delete", "update", "check", "approve", "create",
  "generate", "set", "write", "ship", "add", "run", "make", "optimize", "fix",
  "summarize", "give", "keep", "ensure", "reserve", "order", "transfer",
  "export", "upgrade", "translate", "prepare", "apply", "block", "assign",
  "compare", "tell", "pause", "archive", "roll", "handle"
]);

const KNOWN_TOPICS = [
  "python", "java", "javascript", "typescript", "react", "fastapi", "express",
  "sqlite", "postgres", "karnataka", "bengaluru", "delhi", "mumbai", "laptop",
  "programming", "gaming", "machine learning", "tcp", "udp", "rest", "graphql",
  "cors", "tfidf", "gemini", "clarityai", "recharts", "docker", "nginx"
];

export function lemmatizeToken(token: string): string {
  const lower = token.toLowerCase();
  if (LEMMA_MAP[lower]) return LEMMA_MAP[lower];
  if (lower.length > 4 && lower.endsWith("ies")) return lower.slice(0, -3) + "y";
  if (lower.length > 4 && lower.endsWith("ing")) return lower.slice(0, -3);
  if (lower.length > 3 && lower.endsWith("ed")) return lower.slice(0, -2);
  return lower;
}

export function extractEntities(text: string): ExtractedEntities {
  const lower = text.toLowerCase();

  const dates = Array.from(
    text.matchAll(/\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d{4}-\d{2}-\d{2}\b/gi)
  ).map((m) => m[0]);

  const relativeDates = Array.from(
    lower.matchAll(/\b(?:tomorrow|today|yesterday|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|year)|this\s+(?:weekend|friday|week)|last\s+(?:quarter|week|month|year)|early\s+next\s+year|in\s+a\s+couple\s+of\s+days|over\s+the\s+weekend|later|before\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/gi)
  ).map((m) => m[0]);

  const times = Array.from(
    lower.matchAll(/\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)\b|\b(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:ist|utc|est|pst)?\b/gi)
  ).map((m) => m[0]);

  const ambiguousTimes = Array.from(
    lower.matchAll(/\b(?:for|at|around)\s+(?:1[0-2]|[1-9])(?!\s*(?:am|pm|:|\d|%|gb|mb|kg|usd|inr|people|guests|sentences|words))\b|\baround\s+noon\b|\blater\b/gi)
  ).map((m) => m[0]);

  const numbers = Array.from(
    text.matchAll(/\b\d[\d,]*(?:\.\d+)?\b/g)
  ).map((m) => m[0]);

  const currencies = Array.from(
    text.matchAll(/\b(?:inr|usd|eur|rs\.?|rupees?|dollars?)\b|\$\d+|\₹\d+/gi)
  ).map((m) => m[0]);

  const pronouns = Array.from(
    lower.matchAll(/\b(?:it|its|they|them|their|he|him|his|she|her|hers)\b/g)
  ).map((m) => m[0]);

  const demonstratives = Array.from(
    lower.matchAll(/\b(?:that\s+one|the\s+first\s+option|the\s+second\s+one|the\s+previous\s+option|those|this\s+configuration|the\s+other\s+server|the\s+same\s+thing|that|these)\b/g)
  ).map((m) => m[0]);

  const topics = KNOWN_TOPICS.filter((t) => new RegExp(`\\b${t}\\b`, "i").test(lower));

  const locations = Array.from(
    text.matchAll(/\b(?:karnataka|bengaluru|bangalore|delhi|mumbai|india|european\s+region|hsr\s+layout|indiranagar|france|japan|brazil)\b/gi)
  ).map((m) => m[0]);

  const emails = Array.from(
    text.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)
  ).map((m) => m[0]);

  return {
    dates,
    relativeDates,
    times,
    ambiguousTimes,
    numbers,
    currencies,
    pronouns,
    demonstratives,
    topics,
    locations,
    emails,
  };
}

export function preprocessInput(rawInput: string): PreprocessedInput {
  let normalized = rawInput.trim().replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  for (const [pattern, replacement] of CONTRACTIONS) {
    normalized = normalized.replace(pattern, replacement);
  }
  normalized = normalized.replace(/\s+/g, " ").trim();

  const rawTokens = normalized
    .toLowerCase()
    .replace(/[^a-z0-9@._\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const lemmas = rawTokens.map(lemmatizeToken);
  const contentTokens = lemmas.filter((t) => !STOPWORDS.has(t));

  const bigrams: string[] = [];
  for (let i = 0; i < lemmas.length - 1; i++) {
    bigrams.push(`${lemmas[i]}_${lemmas[i + 1]}`);
  }

  const isQuestion =
    rawInput.trim().endsWith("?") ||
    /^(what|who|where|when|why|how|which|is|are|can|could|would|do|does|did|should)\b/i.test(normalized);

  const isPoliteWrapper = POLITE_WRAPPERS.some((rx) => rx.test(normalized));
  const firstToken = lemmas[0] || "";
  const isImperative = IMPERATIVE_STARTERS.has(firstToken) || (isPoliteWrapper && lemmas.some((t) => IMPERATIVE_STARTERS.has(t)));

  const entities = extractEntities(rawInput);

  return {
    original: rawInput,
    normalized,
    tokens: rawTokens,
    lemmas: contentTokens.length > 0 ? lemmas : rawTokens,
    bigrams,
    wordCount: rawTokens.length,
    isQuestion,
    isPoliteWrapper,
    isImperative,
    entities,
  };
}
