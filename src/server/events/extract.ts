import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";

import { looksLikeDate, parseEventDate, zonedDate } from "./dates";
import type { EventParseContext, ScrapedEvent } from "./types";

/** Collapses whitespace and decodes the odd leftover entity. */
export function clean(text: string | null | undefined): string {
  return (text ?? "")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function absolute(href: string | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, base);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

/** ISO 8601 with a time but no offset is wall-clock time in the city. */
export function parseIsoInZone(value: string, timeZone: string): { date: Date; allDay: boolean } | null {
  const text = value.trim();
  const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return {
      date: zonedDate(timeZone, Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])),
      allDay: true,
    };
  }
  const local = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/);
  if (local) {
    return {
      date: zonedDate(
        timeZone,
        Number(local[1]),
        Number(local[2]) - 1,
        Number(local[3]),
        Number(local[4]),
        Number(local[5]),
      ),
      allDay: false,
    };
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return { date, allDay: false };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* schema.org Event in JSON-LD                                         */
/* ------------------------------------------------------------------ */

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

function typesOf(node: Record<string, JsonValue>): string[] {
  const type = node["@type"];
  if (Array.isArray(type)) return type.map(String);
  return type ? [String(type)] : [];
}

function textOf(value: JsonValue | undefined): string | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return clean(value) || undefined;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return textOf(value[0]);
  if (typeof value === "object") return textOf(value.name ?? value.url ?? value["@id"]);
  return undefined;
}

function collectEvents(node: JsonValue, out: Array<Record<string, JsonValue>>): void {
  if (Array.isArray(node)) {
    for (const child of node) collectEvents(child, out);
    return;
  }
  if (!node || typeof node !== "object") return;
  if (typesOf(node).some((type) => /Event$/.test(type))) {
    out.push(node);
    return;
  }
  for (const key of ["@graph", "itemListElement", "item", "mainEntity", "subEvent"]) {
    if (key in node) collectEvents(node[key], out);
  }
}

/**
 * Every schema.org Event embedded in a page. Many venue and listing sites
 * publish these for search engines; when present they beat scraping markup.
 */
export function extractJsonLdEvents(html: string, ctx: EventParseContext): ScrapedEvent[] {
  const $ = cheerio.load(html);
  const nodes: Array<Record<string, JsonValue>> = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    const raw = $(element).contents().text();
    try {
      collectEvents(JSON.parse(raw) as JsonValue, nodes);
    } catch {
      // A malformed block is the site's problem; skip it.
    }
  });

  const results: ScrapedEvent[] = [];
  for (const node of nodes) {
    const title = textOf(node.name);
    const url = absolute(textOf(node.url) ?? textOf(node["@id"]), ctx.url);
    if (!title || !url) continue;

    const start = typeof node.startDate === "string" ? parseIsoInZone(node.startDate, ctx.timeZone) : null;
    const end = typeof node.endDate === "string" ? parseIsoInZone(node.endDate, ctx.timeZone) : null;

    const location = node.location as Record<string, JsonValue> | undefined;
    const venue = location && typeof location === "object" ? textOf(location.name ?? location) : undefined;

    const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
    let priceText: string | undefined;
    let free = node.isAccessibleForFree === true;
    if (offers && typeof offers === "object" && !Array.isArray(offers)) {
      const price = offers.price ?? offers.lowPrice;
      if (price !== undefined && price !== null) {
        const amount = Number(price);
        if (amount === 0) free = true;
        priceText = amount === 0 ? "Free" : `${textOf(offers.priceCurrency) ?? ""} ${price}`.trim();
      }
    }

    results.push({
      title,
      url,
      venue,
      summary: textOf(node.description)?.slice(0, 600),
      startsAt: start?.date ?? null,
      endsAt: end?.date ?? null,
      allDay: start?.allDay ?? false,
      priceText,
      free,
      imageUrl: absolute(textOf(node.image), ctx.url) ?? undefined,
    });
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* iCalendar (RFC 5545)                                                */
/* ------------------------------------------------------------------ */

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescapeIcal(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function parseIcalDate(
  value: string,
  params: Record<string, string>,
  fallbackZone: string,
): { date: Date; allDay: boolean } | null {
  const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) return null;
  const [, y, mo, d, h, mi, , utc] = match;
  if (!h) {
    return { date: zonedDate(fallbackZone, Number(y), Number(mo) - 1, Number(d)), allDay: true };
  }
  if (utc) {
    return { date: new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))), allDay: false };
  }
  const zone = params.TZID ?? fallbackZone;
  try {
    return { date: zonedDate(zone, Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)), allDay: false };
  } catch {
    // Unknown TZID label: the city's own zone is the best guess.
    return {
      date: zonedDate(fallbackZone, Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)),
      allDay: false,
    };
  }
}

/** VEVENTs from an .ics feed, such as The Events Calendar's `?ical=1`. */
export function parseIcal(text: string, ctx: EventParseContext): ScrapedEvent[] {
  if (!/BEGIN:VCALENDAR/.test(text)) return [];
  const results: ScrapedEvent[] = [];
  let current: Record<string, { value: string; params: Record<string, string> }> | null = null;

  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const title = current.SUMMARY ? clean(unescapeIcal(current.SUMMARY.value)) : "";
        const url = absolute(current.URL?.value, ctx.url);
        const start = current.DTSTART
          ? parseIcalDate(current.DTSTART.value, current.DTSTART.params, ctx.timeZone)
          : null;
        const end = current.DTEND ? parseIcalDate(current.DTEND.value, current.DTEND.params, ctx.timeZone) : null;
        if (title && url) {
          const description = current.DESCRIPTION
            ? clean(unescapeIcal(current.DESCRIPTION.value).replace(/<[^>]+>/g, " "))
            : undefined;
          results.push({
            title,
            url,
            externalId: current.UID?.value,
            venue: current.LOCATION
              ? clean(unescapeIcal(current.LOCATION.value)).split(",")[0] || undefined
              : undefined,
            summary: description?.slice(0, 600),
            categoryText: current.CATEGORIES ? clean(unescapeIcal(current.CATEGORIES.value)) : undefined,
            startsAt: start?.date ?? null,
            // An all-day DTEND is exclusive: the event ends the day before.
            endsAt: end ? new Date(end.date.getTime() - (end.allDay ? 60_000 : 0)) : null,
            allDay: start?.allDay ?? false,
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const [name, ...paramParts] = line.slice(0, colon).split(";");
    const params: Record<string, string> = {};
    for (const part of paramParts) {
      const [key, value] = part.split("=");
      if (key && value) params[key.toUpperCase()] = value.replace(/^"|"$/g, "");
    }
    current[name.toUpperCase()] = { value: line.slice(colon + 1), params };
  }
  return results;
}

/* ------------------------------------------------------------------ */
/* Listing cards in HTML                                               */
/* ------------------------------------------------------------------ */

export type CardOptions = {
  /** Which links are event pages, tested against the URL's pathname. */
  linkPattern: RegExp;
  /** Lines that are never a venue ("Read more", "Book now"…). */
  ignoreLines?: RegExp;
  /** Lines that name a category rather than a place. */
  categoryLines?: RegExp;
};

const NOISE = /^(read more|more|mehr|book now|book|tickets?|details|find out more|learn more|view event|see more|weiterlesen|\(?photo|©|foto)/i;

/** The smallest ancestor that holds this event link and no other event link. */
function cardFor(
  $: cheerio.CheerioAPI,
  link: Element,
  href: string,
  isEventHref: (href: string) => boolean,
): cheerio.Cheerio<AnyNode> {
  let node = $(link);
  for (let depth = 0; depth < 7; depth += 1) {
    const parent = node.parent();
    if (!parent.length || parent.is("body, main, html")) break;
    const others = new Set<string>();
    parent.find("a[href]").each((_, anchor) => {
      const other = $(anchor).attr("href");
      if (other && isEventHref(other) && other !== href) others.add(other);
    });
    if (others.size > 0) break;
    node = parent;
  }
  return node;
}

/** Visible text lines of a card, one per leaf block. */
function linesOf($: cheerio.CheerioAPI, card: cheerio.Cheerio<AnyNode>): string[] {
  const lines: string[] = [];
  const blocks = "p, li, h1, h2, h3, h4, h5, h6, time, span, div, dd, dt, small, strong, em, a";
  card.find(blocks).each((_, element) => {
    const $element = $(element);
    if ($element.find(blocks).length > 0) {
      // Only take the text that sits directly in this element.
      const own = clean(
        $element
          .contents()
          .filter((__, child) => child.type === "text")
          .text(),
      );
      if (own) lines.push(own);
      return;
    }
    const text = clean($element.text());
    if (text) lines.push(text);
  });
  if (lines.length === 0) {
    const text = clean(card.text());
    if (text) lines.push(text);
  }
  return [...new Set(lines)];
}

/**
 * Reads a listing page as a set of cards, one per event link.
 *
 * It keys on link shape, not CSS classes, so a redesign that keeps URLs keeps
 * working. Inside a card: the title is the link (or heading) text, the date is
 * a <time datetime> or the first line that parses as a date, and the venue is
 * the first short line left over.
 */
export function extractCards(html: string, ctx: EventParseContext, options: CardOptions): ScrapedEvent[] {
  const $ = cheerio.load(html);
  const pageUrl = new URL(ctx.url);

  const isEventHref = (href: string): boolean => {
    try {
      const url = new URL(href, pageUrl);
      if (url.host.replace(/^www\./, "") !== pageUrl.host.replace(/^www\./, "")) return false;
      return options.linkPattern.test(url.pathname);
    } catch {
      return false;
    }
  };

  const seen = new Set<string>();
  const results: ScrapedEvent[] = [];

  $("a[href]").each((_, anchor) => {
    const href = $(anchor).attr("href");
    if (!href || !isEventHref(href)) return;
    const url = absolute(href, ctx.url);
    if (!url || seen.has(url)) return;

    const card = cardFor($, anchor, href, isEventHref);
    const heading = clean(card.find("h1, h2, h3, h4, h5").first().text());
    const linkTexts = card
      .find("a[href]")
      .toArray()
      .filter((element) => {
        const other = $(element).attr("href");
        return other ? absolute(other, ctx.url) === url : false;
      })
      .map((element) => clean($(element).text() || $(element).attr("title") || ""))
      .filter((text) => text && !NOISE.test(text));
    const title = heading || linkTexts.sort((a, b) => b.length - a.length)[0] || "";
    if (!title || title.length < 3) return;
    seen.add(url);

    let startsAt: Date | null = null;
    let endsAt: Date | null = null;
    let allDay = false;
    let dateText: string | undefined;

    const times = card.find("time[datetime]").toArray();
    if (times.length > 0) {
      const first = parseIsoInZone($(times[0]).attr("datetime") ?? "", ctx.timeZone);
      const last =
        times.length > 1 ? parseIsoInZone($(times[times.length - 1]).attr("datetime") ?? "", ctx.timeZone) : null;
      if (first) {
        startsAt = first.date;
        allDay = first.allDay;
        endsAt = last?.date ?? null;
        dateText = clean(card.find("time").first().parent().text()) || undefined;
      }
    }

    const lines = linesOf($, card).filter((line) => line !== title && !NOISE.test(line));
    if (!startsAt) {
      const dateLine = lines.find((line) => looksLikeDate(line) && line.length < 120);
      if (dateLine) {
        const parsed = parseEventDate(dateLine, ctx.timeZone, ctx.now);
        if (parsed) {
          startsAt = parsed.start;
          endsAt = parsed.end;
          allDay = parsed.allDay;
          dateText = dateLine;
        }
      }
    }

    const rest = lines.filter((line) => line !== dateText && !(dateText && dateText.includes(line)));
    const categoryText = options.categoryLines
      ? rest.find((line) => options.categoryLines!.test(line))
      : undefined;
    const venue = rest.find(
      (line) =>
        line !== categoryText &&
        line.length <= 80 &&
        !looksLikeDate(line) &&
        !(options.ignoreLines?.test(line) ?? false) &&
        !/^[\d\s:.,–-]+$/.test(line),
    );
    const summary = rest
      .filter((line) => line !== venue && line !== categoryText && line.length > 40)
      .join(" ")
      .slice(0, 600);

    const image = card.find("img").first();
    const imageUrl = absolute(image.attr("data-src") ?? image.attr("src"), ctx.url) ?? undefined;

    results.push({
      title,
      url,
      venue,
      summary: summary || undefined,
      categoryText,
      startsAt,
      endsAt,
      allDay,
      dateText,
      imageUrl,
    });
  });

  return results;
}
