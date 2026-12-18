import type { EventCity, EventKind } from "../db/schema";
import { dayKey } from "./dates";

export const CITY_TIME_ZONES: Record<string, string> = {
  dublin: "Europe/Dublin",
  berlin: "Europe/Berlin",
};

/**
 * Kinds, checked in order: the first whose words appear wins. Words are
 * matched on whole-word boundaries, so "art" never matches "department".
 */
const KIND_WORDS: Array<[EventKind, string[]]> = [
  ["film", ["film", "films", "cinema", "screening", "screenings", "kino", "movie", "documentary", "filmfest", "shorts"]],
  ["words", ["reading", "readings", "book", "books", "poetry", "poet", "author", "writer", "writers", "literature", "literary", "lesung", "talk", "talks", "lecture", "podcast", "storytelling", "library", "bloomsday", "spoken word"]],
  ["theatre", ["theatre", "theater", "play", "musical", "opera", "dance", "ballet", "comedy", "comedian", "cabaret", "circus", "burlesque", "variety", "panto", "pantomime", "improv", "tanz", "varieté", "show"]],
  ["music", ["concert", "concerts", "gig", "gigs", "live music", "orchestra", "symphony", "choir", "gospel", "jazz", "trad", "session", "dj", "techno", "festival of music", "konzert", "band", "recital", "philharmonic", "noise", "drone", "rave", "club night", "music"]],
  ["art", ["exhibition", "exhibitions", "opening", "vernissage", "finissage", "galerie", "gallery", "museum", "art", "arts", "painting", "photography", "sculpture", "installation", "ausstellung", "design", "craft", "heritage", "history", "tour", "walk"]],
  ["family", ["family", "families", "kids", "children", "child", "toddler", "baby", "storytime", "teens", "kinder", "familie"]],
  ["festive", ["christmas", "xmas", "santa", "advent", "winter", "market", "markets", "weihnachtsmarkt", "weihnachten", "new year", "silvester", "fair", "lights", "twinkle"]],
];

function hasWord(haystack: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}])${escaped}(?:[^\\p{L}]|$)`, "iu").test(haystack);
}

export function classifyEvent(input: { title: string; categoryText?: string | null; summary?: string | null }): EventKind {
  // The listing's own label is the strongest signal, then the title, then the blurb.
  for (const text of [input.categoryText ?? "", input.title, input.summary ?? ""]) {
    if (!text) continue;
    for (const [kind, words] of KIND_WORDS) {
      if (words.some((word) => hasWord(text, word))) return kind;
    }
  }
  return "other";
}

export function looksFree(text: string | null | undefined): boolean {
  if (!text) return false;
  return /\bfree\b|\bkostenlos\b|\beintritt frei\b|\bgratis\b|[€£$]\s?0(?:[.,]00)?\b/i.test(text) &&
    !/\bfree (?:wifi|wi-fi|parking|cancellation)\b/i.test(text);
}

/** Same event on two listings: same normalised title, same city, same day. */
export function fingerprintEvent(
  title: string,
  city: EventCity,
  startsAt: Date | null | undefined,
  timeZone: string = CITY_TIME_ZONES[city] ?? "UTC",
): string {
  const normalised = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const day = startsAt ? dayKey(timeZone, startsAt) : "undated";
  return `${city}|${day}|${normalised}`;
}
