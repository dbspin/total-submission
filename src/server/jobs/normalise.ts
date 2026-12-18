import { createHash } from "node:crypto";

import type { JobContractType, JobCountry, JobSeniority } from "../db/schema";
import { dublinDate, parseLooseDate } from "../scrapers/dates";

/**
 * Normalisation shared by every job board.
 *
 * Boards disagree about everything: dates, salaries, and whether "Georgia"
 * means Tbilisi or Atlanta. Everything here is deterministic, which is what
 * keeps the Jobs tab free of AI cost.
 */

export function cleanText(value: string | null | undefined): string {
  return (value ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function stripHtml(value: string): string {
  return cleanText(
    value
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  );
}

/** Employer + title + city + country, so the same role on two boards collapses. */
export function fingerprintJob(
  employer: string | undefined,
  title: string,
  country: string,
  city?: string | undefined,
): string {
  const normalise = (value: string) =>
    value
      .toLowerCase()
      .replace(/\b(m\/f\/d|m\/w\/d|all genders|all genders welcome)\b/g, "")
      .replace(/[^a-z0-9\u10d0-\u10ff ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  return createHash("sha256")
    .update([normalise(employer ?? ""), normalise(title), normalise(city ?? ""), country].join("|"))
    .digest("hex")
    .slice(0, 32);
}

const COUNTRY_HINTS: Array<{ pattern: RegExp; country: JobCountry }> = [
  // US first: "Georgia" alone is ambiguous, "Atlanta" is not.
  {
    pattern: /\b(usa|u\.s\.a|united states|atlanta|new york|california|texas|boston|chicago)\b/i,
    country: "OTHER",
  },
  {
    pattern:
      /\b(ireland|éire|eire|dublin|baile átha cliath|cork|galway|limerick|waterford|sligo|kilkenny|wexford|athlone|dundalk|tralee|wicklow|maynooth)\b/i,
    country: "IE",
  },
  {
    pattern:
      /\b(united kingdom|uk|england|scotland|wales|northern ireland|london|manchester|birmingham|leeds|glasgow|edinburgh|bristol|liverpool|sheffield|newcastle|cardiff|belfast|nottingham|brighton)\b/i,
    country: "GB",
  },
  {
    pattern:
      /\b(germany|deutschland|berlin|münchen|munich|hamburg|köln|cologne|frankfurt|stuttgart|düsseldorf|dusseldorf|leipzig|dresden|hannover|nürnberg|nuremberg|freiburg|potsdam|bremen|bonn)\b/i,
    country: "DE",
  },
  {
    pattern:
      /\b(georgia|საქართველო|tbilisi|თბილისი|batumi|ბათუმი|kutaisi|ქუთაისი|rustavi|რუსთავი|gori|გორი|zugdidi|ზუგდიდი|telavi|თელავი)\b/i,
    country: "GE",
  },
  {
    pattern:
      /\b(remote|remote[- ]first|homeoffice|home office|work from home|fully remote|distributed team)\b/i,
    country: "REMOTE",
  },
];

/** Best guess at the country from whatever location text the board gives us. */
export function inferCountry(text: string, fallback: JobCountry): JobCountry {
  for (const hint of COUNTRY_HINTS) {
    if (hint.pattern.test(text)) return hint.country;
  }
  return fallback;
}

export function inferRemote(text: string): boolean {
  return /\b(remote|remote-friendly|homeoffice|home office|work from home|home-based|distributed)\b/i.test(
    text,
  );
}

/** Extracts the first city-ish token from a location string. */
export function inferCity(location: string): string | undefined {
  const cleaned = cleanText(location).replace(/\(.*?\)/g, "");
  const first = cleaned.split(/[,;·|/]/)[0]?.trim();
  if (!first) return undefined;
  if (/\b(remote|anywhere|nationwide|uk-wide|home office)\b/i.test(first)) return undefined;
  return first.length > 1 ? first : undefined;
}

function parseAmount(raw: string, thousandsWithDots: boolean): number | null {
  let value = raw.trim().toLowerCase();
  let multiplier = 1;
  if (/k$/.test(value.replace(/\s+/g, ""))) {
    multiplier = 1000;
    value = value.replace(/\s*k$/i, "");
  }
  if (thousandsWithDots || /^\d{1,3}(\.\d{3})+$/.test(value)) {
    value = value.replace(/\./g, "");
  }
  value = value.replace(/,/g, "").trim();
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.round(parsed * multiplier);
}

export type SalaryInfo = {
  text?: string;
  min?: number;
  max?: number;
  currency: string;
};

/** Handles "£30k–£40k", "€89.700 - 152.300", "£30,130 per annum". */
export function parseSalary(text: string | undefined, fallbackCurrency = "EUR"): SalaryInfo {
  const cleaned = cleanText(text);
  if (
    !cleaned ||
    /not specified|competitive|negotiable|dependent on experience|see advert|voluntary/i.test(cleaned)
  ) {
    return { text: cleaned || undefined, currency: fallbackCurrency };
  }

  const currency = /£/.test(cleaned)
    ? "GBP"
    : /€/.test(cleaned)
      ? "EUR"
      : /\$/.test(cleaned)
        ? "USD"
        : fallbackCurrency;

  const thousandsWithDots = /\d{1,3}(\.\d{3})+/.test(cleaned);
  const amounts = [...cleaned.matchAll(/(\d[\d.,]*\s*k?)/gi)]
    .map((match) => parseAmount(match[1], thousandsWithDots))
    .filter((value): value is number => value !== null && value >= 1000)
    .slice(0, 4);

  if (amounts.length === 0) return { text: cleaned, currency };

  return {
    text: cleaned,
    min: Math.min(...amounts),
    max: Math.max(...amounts),
    currency,
  };
}

export function inferSeniority(title: string): JobSeniority {
  const text = title.toLowerCase();
  if (/\b(head of|chief|lead|principal|director of)\b/.test(text)) return "lead";
  if (/\b(senior|sr\.?)\b/.test(text)) return "senior";
  if (/\b(junior|graduate|assistant|intern|trainee|entry|praktikum|werkstudent)\b/.test(text)) {
    return "junior";
  }
  return "unknown";
}

export function inferContractType(text: string): JobContractType {
  const haystack = text.toLowerCase();
  if (/\b(freelance|freischaffend|freiberuflich)\b/.test(haystack)) return "freelance";
  if (/\b(internship|intern|praktikum|praktikant|werkstudent)\b/.test(haystack)) return "internship";
  if (/\b(part[- ]time|teilzeit|job share)\b/.test(haystack)) return "part_time";
  if (/\b(fixed[- ]term|contract|befristet|maternity cover)\b/.test(haystack)) return "contract";
  if (/\b(temporary|seasonal|temporär)\b/.test(haystack)) return "temporary";
  if (/\b(permanent|full[- ]time|vollzeit|unbefristet)\b/.test(haystack)) return "permanent";
  return "unknown";
}

/** Board dates arrive as RSS dates, ISO strings, "14th November 2026" or "24.12.2026". */
export function parseBoardDate(value: string | null | undefined): Date | null {
  const text = cleanText(value ?? "");
  if (!text) return null;

  if (/\d{4}/.test(text)) {
    const iso = Date.parse(text);
    if (!Number.isNaN(iso)) return new Date(iso);
  }

  const german = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (german) {
    return new Date(Date.UTC(Number(german[3]), Number(german[2]) - 1, Number(german[1]), 12));
  }

  const loose = parseLooseDate(text.replace(/(\d+)(st|nd|rd|th)/gi, "$1"));
  return loose.date;
}

const GEORGIAN_MONTHS: Record<string, number> = {
  იანვარი: 0,
  თებერვალი: 1,
  მარტი: 2,
  აპრილი: 3,
  მაისი: 4,
  ივნისი: 5,
  ივლისი: 6,
  აგვისტო: 7,
  სექტემბერი: 8,
  ოქტომბერი: 9,
  ნოემბერი: 10,
  დეკემბერი: 11,
};

/**
 * jobs.ge publishes dates as "24 ნოემბერი" — a day number and a Georgian month,
 * with no year. Same forward-inference rule as the funding adapters.
 */
export function parseGeorgianDate(text: string, now: Date = new Date()): Date | null {
  const match = cleanText(text).match(/(\d{1,2})\s+([\p{L}]+)/u);
  if (!match) return null;

  const day = Number(match[1]);
  const monthIndex = GEORGIAN_MONTHS[match[2]];
  if (monthIndex === undefined) return null;

  const year = Number(
    new Intl.DateTimeFormat("en-IE", { timeZone: "Europe/Dublin", year: "numeric" }).format(now),
  );

  let candidate = dublinDate(year, monthIndex, day, 17, 0);
  if (candidate.getTime() < now.getTime() - 45 * 86_400_000) {
    candidate = dublinDate(year + 1, monthIndex, day, 17, 0);
  }
  return candidate;
}
