import * as cheerio from "cheerio";

import { parseEventDate } from "../dates";
import { clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

/**
 * ART@Berlin's post feed (WordPress RSS). Exhibition posts are titled
 * "Artist | Title | Venue | 15.12.2026–17.01.2027"; posts without that shape
 * (news, essays) are skipped.
 */
export const artAtBerlinAdapter: EventSourceAdapter = {
  key: "artatberlin_rss",
  label: "ART@Berlin exhibitions (RSS)",
  transport: "rss",
  notes: "Reads the WordPress feed and keeps posts titled 'Artist | Title | Venue | dates'.",
  parse(body, ctx) {
    const $ = cheerio.load(body, { xml: true });
    const results: ScrapedEvent[] = [];
    $("item").each((_, element) => {
      const item = $(element);
      const raw = clean(item.children("title").first().text());
      const url = clean(item.children("link").first().text());
      const parts = raw.split(/\s+\|\s+/).map(clean).filter(Boolean);
      if (parts.length < 3 || !url) return;

      const dateText = parts[parts.length - 1];
      const parsed = parseEventDate(dateText, ctx.timeZone, ctx.now);
      if (!parsed) return;

      const venue = parts[parts.length - 2];
      const title = parts.slice(0, -2).join(": ");
      const description = clean(
        cheerio.load(item.children("description").first().text() || "").text(),
      ).slice(0, 600);

      results.push({
        title,
        url,
        venue,
        categoryText: "Exhibition",
        startsAt: parsed.start,
        endsAt: parsed.end,
        allDay: true,
        dateText,
        summary: description || undefined,
      });
    });
    return results;
  },
};
