import { getFormatPrefs } from "../format";
import type { EventKind } from "../db/schema";
import { getSetting } from "../settings";

/**
 * How well an event fits: fine art and underground culture, ideally free or
 * cheap. Deterministic and local, like job matching: whole-word matches on
 * the title, the listing's category, venue and blurb, plus the listing's own
 * focus. 0–100; the Events tab shows "picks" at or above `events.min_score`.
 */

export type EventPrefs = {
  hiddenKinds: Set<EventKind>;
  minScore: number;
  /** In the person's own currency (no conversion). At or below this an event counts as cheap. */
  maxPrice: number;
  /** Currency symbol for the score reasons. */
  symbol: string;
  /** The person's own words that make an event a pick. */
  extraTerms: string[];
  /** Words that sink an event. */
  muteTerms: string[];
};

export const DEFAULT_HIDDEN_KINDS = "family,festive";

export function loadEventPrefs(): EventPrefs {
  const list = (key: string, fallback: string) =>
    getSetting(key, fallback)
      .split(",")
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean);
  return {
    hiddenKinds: new Set(list("events.hidden_kinds", DEFAULT_HIDDEN_KINDS) as EventKind[]),
    minScore: Number(getSetting("events.min_score", "40")) || 0,
    maxPrice: Number(getSetting("events.max_price", "15")) || 0,
    symbol: getFormatPrefs().symbol,
    extraTerms: list("events.extra_terms", ""),
    muteTerms: list("events.mute_terms", ""),
  };
}

const FINE_ART = [
  "exhibition", "exhibitions", "opening", "vernissage", "finissage", "gallery", "galerie", "artist talk",
  "in conversation", "contemporary", "installation", "video art", "sound art", "performance art", "live art",
  "artist-run", "project space", "projektraum", "kunstraum", "kunstverein", "ausstellung", "eröffnung",
  "curator", "curated", "curatorial", "studio visit", "studios", "painting", "sculpture", "drawing",
  "printmaking", "photography", "biennale", "biennial", "visual art", "visual arts", "artists",
];

const UNDERGROUND = [
  "underground", "diy", "experimental", "avant-garde", "avantgarde", "noise", "improv", "improvised",
  "improvisation", "free jazz", "drone", "ambient", "electroacoustic", "modular", "techno", "rave",
  "club night", "warehouse", "collective", "kollektiv", "zine", "zines", "queer", "punk", "post-punk",
  "squat", "hausprojekt", "community radio", "radio", "open mic", "slam", "independent", "fringe",
  "launch", "micro-cinema", "film club", "cine club", "screening", "listening session", "residency",
  "workshop", "reading group", "artist-led", "subculture", "subkultur", "self-organised", "self-organized",
];

const MAINSTREAM = [
  "tribute", "arena", "3arena", "stadium", "o2", "uber arena", "musical", "panto", "pantomime",
  "dinner show", "santa", "christmas market", "weihnachtsmarkt", "bus tour", "hop-on", "boat tour",
  "pub crawl", "the greatest hits", "on ice", "holiday on ice", "christmas garden", "job fair", "trade fair",
];

const KIND_POINTS: Record<EventKind, number> = {
  art: 25,
  film: 12,
  words: 10,
  music: 8,
  theatre: 8,
  other: 0,
  family: -25,
  festive: -20,
};

function has(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:[^\\p{L}\\p{N}]|$)`, "iu").test(text);
}

function firstHit(text: string, words: string[]): string | null {
  return words.find((word) => has(text, word)) ?? null;
}

/**
 * The lowest price written in the text: "€12", "£12", "$12", "12 €", "12,50 EUR",
 * "Tickets from €8". The number is returned as written: nothing is converted. "Free", "Eintritt frei", "kostenlos" are 0. Null when
 * nothing price-like appears.
 */
export function parsePrice(text: string | null | undefined): number | null {
  if (!text) return null;
  if (/\b(free|kostenlos|gratis|eintritt frei|free entry|free admission)\b/i.test(text)) return 0;
  const amounts: number[] = [];
  for (const match of text.matchAll(/[€£$]\s?(\d{1,4}(?:[.,]\d{1,2})?)|(\d{1,4}(?:[.,]\d{1,2})?)\s?(?:[€£$]|eur\b|euro\b|gbp\b|usd\b)/gi)) {
    const raw = (match[1] ?? match[2]).replace(",", ".");
    const value = Number(raw);
    if (Number.isFinite(value)) amounts.push(value);
  }
  return amounts.length > 0 ? Math.min(...amounts) : null;
}

export type ScoreInput = {
  title: string;
  kind: EventKind;
  categoryText?: string | null;
  venue?: string | null;
  summary?: string | null;
  priceText?: string | null;
  free?: boolean;
  /** The listing's focus from its config: "art", "underground" or "general". */
  sourceFocus?: string;
};

export function scoreEvent(
  input: ScoreInput,
  prefs: EventPrefs,
): { score: number; reasons: string[]; priceMin: number | null } {
  const reasons: string[] = [];
  const text = [input.title, input.categoryText, input.venue, input.summary].filter(Boolean).join(" · ");
  let score = 20;

  const kindPoints = KIND_POINTS[input.kind];
  if (kindPoints) {
    score += kindPoints;
    reasons.push(`${input.kind} ${kindPoints > 0 ? "+" : ""}${kindPoints}`);
  }

  if (input.sourceFocus === "art" || input.sourceFocus === "underground") {
    score += 15;
    reasons.push(`${input.sourceFocus} listing +15`);
  }

  const art = firstHit(text, FINE_ART);
  if (art) {
    score += 20;
    reasons.push(`“${art}” +20`);
  }
  const underground = firstHit(text, UNDERGROUND);
  if (underground) {
    score += 20;
    reasons.push(`“${underground}” +20`);
  }
  const extra = firstHit(text, prefs.extraTerms);
  if (extra) {
    score += 20;
    reasons.push(`your word “${extra}” +20`);
  }

  const mainstream = firstHit(text, MAINSTREAM);
  if (mainstream) {
    score -= 30;
    reasons.push(`“${mainstream}” −30`);
  }
  const muted = firstHit(text, prefs.muteTerms);
  if (muted) {
    score -= 100;
    reasons.push(`muted “${muted}”`);
  }

  const priceMin = input.free ? 0 : parsePrice(input.priceText) ?? parsePrice(input.summary);
  if (input.free || priceMin === 0) {
    score += 20;
    reasons.push("free +20");
  } else if (priceMin !== null && priceMin <= prefs.maxPrice) {
    score += 10;
    reasons.push(`${prefs.symbol}${priceMin} +10`);
  } else if (priceMin !== null && priceMin > 40) {
    score -= 15;
    reasons.push(`${prefs.symbol}${priceMin} −15`);
  } else if (/pay what you (can|want)|pwyc|donation|spende/i.test(text)) {
    score += 15;
    reasons.push("pay what you can +15");
  }

  return { score: Math.max(0, Math.min(100, score)), reasons, priceMin };
}
