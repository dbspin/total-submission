import * as cheerio from "cheerio";

import { looksLikeDate, parseEventDate, zonedDate, zonedParts } from "../dates";
import { absolute, clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

const DAY_HEADING =
  /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b.*\b\d{1,2}(st|nd|rd|th)?\b/i;

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

/**
 * The Dublin Event Guide: a weekly round-up of free events, written as one
 * page with a heading per day ("Monday 14 December") and a bullet per event:
 * "Live Animal Crib (10-24 Dec) 11:00-16:00 The Mansion House, Dawson Street".
 * Each bullet usually links to the organiser's own page.
 */
export const dublinEventGuideAdapter: EventSourceAdapter = {
  key: "dublin_event_guide",
  label: "Dublin Event Guide (free events)",
  transport: "html",
  allFree: true,
  notes: "Reads the weekly list: a heading per day, a bullet per event. Every event listed is free.",
  parse(body, ctx) {
    const $ = cheerio.load(body);
    const results: ScrapedEvent[] = [];
    const byUrl = new Map<string, ScrapedEvent>();
    let day: { year: number; month: number; day: number } | null = null;

    $("h1, h2, h3, h4, li").each((_, element) => {
      const $element = $(element);
      const text = clean($element.text());
      if (!text) return;

      if (element.tagName !== "li") {
        if (DAY_HEADING.test(text) && looksLikeDate(text)) {
          const parsed = parseEventDate(text, ctx.timeZone, ctx.now);
          day = parsed ? zonedParts(ctx.timeZone, parsed.start) : null;
        } else if (/^h[12]$/.test(element.tagName)) {
          // A new top-level section that is not a day ends the day's list.
          day = null;
        }
        return;
      }
      if (!day || $element.find("li").length > 0) return;

      const link = $element.find("a[href]").first();
      const href = absolute(link.attr("href"), ctx.url);
      if (href && /dublineventguide\.com\/?(#.*)?$/.test(href)) return;

      // "Title (10-24 Dec) 11:00-16:00 Venue, Street"
      const clock = text.match(/\b\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?/);
      const beforeClock = clock ? text.slice(0, clock.index).trim() : text;
      const afterClock = clock ? text.slice((clock.index ?? 0) + clock[0].length).trim() : "";
      const range = beforeClock.match(/\(([^)]*\d[^)]*)\)/);
      const linkText = clean(link.text());
      const title = clean(
        (linkText && linkText.length > 3 ? linkText : beforeClock)
          .replace(/\((?:booking required|r)\)/gi, "")
          .replace(/\([^)]*\d[^)]*\)/, ""),
      );
      if (!title) return;

      const hour = clock ? Number(clock[0].split(/[:.]/)[0]) : 0;
      const minute = clock ? Number(clock[0].split(/[:.]/)[1].slice(0, 2)) : 0;
      const current = day as { year: number; month: number; day: number };
      const startsAt = zonedDate(ctx.timeZone, current.year, current.month, current.day, hour, minute);

      let endsAt: Date | null = null;
      const endClock = clock?.[0].match(/[-–]\s*(\d{1,2})[:.](\d{2})/);
      if (endClock) {
        endsAt = zonedDate(
          ctx.timeZone,
          current.year,
          current.month,
          current.day,
          Number(endClock[1]),
          Number(endClock[2]),
        );
      }

      const url = href ?? `${ctx.url.replace(/#.*$/, "")}#${slug(title)}`;
      const venue =
        afterClock.replace(/^[,–-]\s*/, "").replace(/\((?:booking required|r)\)/gi, "").trim() || undefined;

      // A run ("Live Animal Crib (10-24 Dec)") is listed under every day it
      // is on. Keep one row and stretch its end to the last day seen.
      const existing = byUrl.get(url);
      if (existing) {
        const dayEnd = zonedDate(ctx.timeZone, current.year, current.month, current.day, 23, 59);
        if (!existing.endsAt || existing.endsAt.getTime() < dayEnd.getTime()) existing.endsAt = dayEnd;
        return;
      }

      const row: ScrapedEvent = {
        title,
        url,
        venue,
        startsAt,
        endsAt,
        allDay: !clock,
        dateText: range ? range[1] : undefined,
        summary: /booking required|\(r\)/i.test(text) ? "Booking required." : undefined,
        free: true,
        priceText: "Free",
      };
      byUrl.set(url, row);
      results.push(row);
    });

    return results;
  },
};
