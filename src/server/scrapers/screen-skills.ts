import * as cheerio from "cheerio";

import { inferDisciplines } from "./arts-council";
import { deadlineConfidence, dublinDate, parseLooseDate } from "./dates";
import { fetchHtml } from "./http";
import type { FetchContext, FetchResult, ScrapedOpportunity, SourceAdapter } from "./types";

const ORIGIN = "https://www.screenireland.ie";
export const SKILLS_LIST_URL = `${ORIGIN}/skills-opportunities`;
export const MENTORING_URL = `${ORIGIN}/skills/screen-mentoring-scheme`;

/** Course pages fetched per run. Each costs one polite request (1.1 s apart). */
const MAX_DETAIL_PAGES = 25;

/**
 * Screen Skills Ireland — the skills arm of Fís Éireann / Screen Ireland.
 *
 * `/skills-opportunities` lists about a hundred course cards, past ones
 * included, each with a title, a "Starting dd.mm.yyyy" date and a venue. The
 * application deadline, cost and audience live on each course's own page
 * ("Deadline for applications: Friday, 8th January 2027."), so `fetch` reads
 * the listing, then the pages of courses that have not started yet, and hands
 * `parse` one bundle:
 *
 *   <section data-ts-page="listing">…listing…</section>
 *   <section data-ts-page="detail" data-url="…">…course page…</section>
 *   <section data-ts-page="mentoring">…Screen Mentoring Scheme page…</section>
 *
 * Undated cards are skipped: on the live page they are almost all finished
 * programmes from earlier years. robots.txt allows these paths (checked Dec 2026).
 */
export const screenSkillsAdapter: SourceAdapter = {
  key: "screen_skills",
  label: "Screen Skills Ireland",
  notes:
    "Expects `article.article__item` cards with `.article__title` and a `time` on /skills-opportunities, and an `.aside-container__item` 'Key Details' list on course pages.",

  async fetch(ctx: FetchContext): Promise<FetchResult> {
    const listing = await fetchHtml(SKILLS_LIST_URL, ctx);
    if (listing.notModified) return listing;

    const upcoming = listCourses(listing.html, new Date())
      .filter((course) => course.upcoming)
      .slice(0, MAX_DETAIL_PAGES);

    const parts = [`<section data-ts-page="listing">${listing.html}</section>`];

    for (const course of upcoming) {
      try {
        const detail = await fetchHtml(course.url, { fetchImpl: ctx.fetchImpl });
        parts.push(
          `<section data-ts-page="detail" data-url="${escapeAttr(course.url)}">${bodyOf(detail.html)}</section>`,
        );
      } catch {
        // A missing course page leaves that course with its start date only.
      }
    }

    try {
      const mentoring = await fetchHtml(MENTORING_URL, { fetchImpl: ctx.fetchImpl });
      parts.push(`<section data-ts-page="mentoring">${bodyOf(mentoring.html)}</section>`);
    } catch {
      // The scheme still appears, undated, from the fallback below.
    }

    return {
      html: parts.join("\n"),
      etag: listing.etag,
      lastModified: listing.lastModified,
      notModified: false,
    };
  },

  parse(html: string): ScrapedOpportunity[] {
    return parseSkillsBundle(html, new Date());
  },
};

type CourseCard = {
  title: string;
  url: string;
  startsAt: Date | null;
  venue?: string;
  upcoming: boolean;
};

/** Reads the course cards from the listing page. */
export function listCourses(html: string, now: Date): CourseCard[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const cards: CourseCard[] = [];
  const startOfToday = dublinDate(
    Number(dublinPart(now, "year")),
    Number(dublinPart(now, "month")) - 1,
    Number(dublinPart(now, "day")),
    0,
    0,
  );

  $("article.article__item").each((_, element) => {
    const $card = $(element);
    const title = clean($card.find(".article__title").first().text());
    const href =
      $card.find("a.article__inner").attr("href") ??
      $card.find("a.article__link").attr("href") ??
      $card.find("a[href]").first().attr("href");
    if (!title || !href) return;

    let url: string;
    try {
      url = new URL(href, ORIGIN).toString();
    } catch {
      return;
    }
    if (!url.startsWith(ORIGIN) || url.includes("/news/") || seen.has(url)) return;
    seen.add(url);

    const startsAt = parseDotDate($card.find("time").first().text());
    const venue = clean($card.find(".article__text").first().text()) || undefined;

    cards.push({
      title,
      url,
      startsAt,
      venue,
      upcoming: startsAt !== null && startsAt.getTime() >= startOfToday.getTime(),
    });
  });

  return cards;
}

/** Turns the bundle `fetch` builds into opportunities. Exported for the offline checks. */
export function parseSkillsBundle(html: string, now: Date): ScrapedOpportunity[] {
  const $ = cheerio.load(html);
  const $listing = $('section[data-ts-page="listing"]');
  const listingHtml = $listing.length > 0 ? ($listing.html() ?? "") : html;

  const details = new Map<string, CourseDetail>();
  $('section[data-ts-page="detail"]').each((_, element) => {
    const url = $(element).attr("data-url");
    if (url) details.set(url, readCourseDetail($.html(element), now));
  });

  const items: ScrapedOpportunity[] = [];

  for (const course of listCourses(listingHtml, now)) {
    if (!course.upcoming) continue;
    items.push(courseToOpportunity(course, details.get(course.url)));
  }

  const $mentoring = $('section[data-ts-page="mentoring"]');
  items.push(mentoringScheme($mentoring.length > 0 ? $mentoring.text() : "", now));

  return items;
}

type CourseDetail = {
  category?: string;
  cost?: string;
  venue?: string;
  deadline: { date: Date | null; inferredYear: boolean; hasTime: boolean } | null;
  deadlineText?: string;
  audience?: string;
};

function readCourseDetail(html: string, now: Date): CourseDetail {
  const $ = cheerio.load(html);
  const keyDetails = new Map<string, string>();

  $(".aside-container__item").each((_, element) => {
    const label = clean($(element).find(".aside-container__label").first().text()).toLowerCase();
    const value = clean(
      $(element)
        .find(".aside-container__information, .aside-container__link")
        .map((__, node) => $(node).text())
        .get()
        .join(", "),
    );
    if (label && value && !keyDetails.has(label)) keyDetails.set(label, value);
  });

  // The category sits above the title in the banner, e.g. "Creatives".
  const category = clean($(".banner-detail__title").first().prevAll("p").first().text()) || undefined;

  const text = clean($.root().text());
  const deadlineMatch = text.match(
    /(?:deadline for applications|application deadline|closing date(?: for applications)?|applications close)\s*(?:is|:)?\s*([^.]{4,80})/i,
  );
  const deadlineText = deadlineMatch ? clean(deadlineMatch[1]) : undefined;
  const deadline = deadlineText ? parseLooseDate(stripOrdinals(deadlineText), now) : null;

  const audienceMatch = text.match(/participant profile:?\s*([^.]{10,240}\.)/i);

  return {
    category,
    cost: keyDetails.get("cost"),
    venue: keyDetails.get("venue"),
    deadline: deadline?.date ? deadline : null,
    deadlineText,
    audience: audienceMatch ? clean(audienceMatch[1]) : undefined,
  };
}

function courseToOpportunity(course: CourseCard, detail: CourseDetail | undefined): ScrapedOpportunity {
  const starts = course.startsAt ? formatDay(course.startsAt) : undefined;
  const venue = detail?.venue ?? course.venue;
  const summaryParts = [
    "Screen Skills Ireland course",
    detail?.category,
    starts ? `starts ${starts}` : undefined,
    venue,
    detail?.cost ? `cost ${detail.cost}` : undefined,
  ].filter(Boolean);

  // A published application deadline wins. Without one, the start date is the
  // last moment to apply, so it stands in, flagged for a human look.
  let closesAt: Date | null = null;
  let deadlineNote: string | undefined;
  let confidence: number;

  if (detail?.deadline?.date) {
    closesAt = detail.deadline.date;
    deadlineNote = detail.deadlineText;
    confidence = deadlineConfidence(detail.deadline);
  } else if (course.startsAt) {
    closesAt = dublinDate(
      Number(dublinPart(course.startsAt, "year")),
      Number(dublinPart(course.startsAt, "month")) - 1,
      Number(dublinPart(course.startsAt, "day")),
      9,
      0,
    );
    deadlineNote = `No deadline published; course starts ${starts}`;
    confidence = 0.5;
  } else {
    confidence = 0.4;
  }

  return {
    title: course.title,
    url: course.url,
    kind: "training",
    status: "open",
    summary: summaryParts.join(" · "),
    disciplines: screenDisciplines(`${course.title} ${detail?.category ?? ""}`),
    opensAt: null,
    closesAt,
    deadlineNote,
    confidence,
    eligibilityMd: detail?.audience,
  };
}

/** The Screen Mentoring Scheme runs one call a year, announced on its own page. */
function mentoringScheme(text: string, now: Date): ScrapedOpportunity {
  const flat = clean(text);
  const match = flat.match(/application deadline[^.]*?\bis\s+([^.]{6,80})/i);
  const raw = match ? clean(match[1]) : undefined;
  const parsed = raw ? parseLooseDate(stripOrdinals(raw), now) : null;
  const date = parsed?.date ?? null;

  return {
    title: "Screen Mentoring Scheme",
    url: MENTORING_URL,
    kind: "training",
    status: date ? (date.getTime() >= now.getTime() ? "open" : "closed") : "unknown",
    summary:
      "Screen Skills Ireland · one-to-one business, creative or technical mentoring, up to 20 hours over 12 months; Screen Ireland pays the mentor. One call a year, usually closing late September.",
    disciplines: ["film", "tv", "animation", "documentary"],
    closesAt: date,
    deadlineNote: raw,
    confidence: parsed?.date ? deadlineConfidence(parsed) : 0.4,
    eligibilityMd:
      "Screen professionals with at least three years' full-time experience relevant to their role. 25 mentees a year.",
  };
}

/* Helpers ---------------------------------------------------------- */

/** Every Screen Skills course is screen work; fall back to film and TV. */
function screenDisciplines(text: string): ScrapedOpportunity["disciplines"] {
  const found = inferDisciplines(text) ?? [];
  return found.length > 0 ? found : ["film", "tv"];
}

function parseDotDate(text: string): Date | null {
  const match = text.match(/\b(\d{1,2})\.(\d{1,2})\.(20\d{2})\b/);
  if (!match) return null;
  return dublinDate(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 0, 0);
}

/** "Friday, 8th January 2027" → "Friday, 8 January 2027", so the day number parses. */
function stripOrdinals(text: string): string {
  return text.replace(/\b(\d{1,2})(st|nd|rd|th)\b/gi, "$1");
}

function dublinPart(date: Date, part: "year" | "month" | "day"): string {
  return (
    new Intl.DateTimeFormat("en-IE", {
      timeZone: "Europe/Dublin",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    })
      .formatToParts(date)
      .find((entry) => entry.type === part)?.value ?? "0"
  );
}

function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("en-IE", {
    timeZone: "Europe/Dublin",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function bodyOf(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, svg, picture, img, header, footer, nav").remove();
  return $("main").html() ?? $("body").html() ?? "";
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}
