import * as cheerio from "cheerio";

import { absolute, clean, parseIsoInZone } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

/**
 * Ticketsolve's public shows feed (`<account>.ticketsolve.com/shows.xml`),
 * documented by Ticketsolve for venues' own websites. Dublin City Council
 * Culture Company's free Culture Club programme is booked through it.
 * One row per show: its first performance is the start, its last the end.
 */
export const ticketsolveAdapter: EventSourceAdapter = {
  key: "ticketsolve",
  label: "Ticketsolve shows feed",
  transport: "xml",
  notes: "Reads shows.xml. Shows with no upcoming performance are skipped.",
  parse(body, ctx) {
    const $ = cheerio.load(body, { xml: true });
    const results: ScrapedEvent[] = [];

    $("show").each((_, element) => {
      const show = $(element);
      const title = clean(show.children("name").first().text());
      const url = absolute(clean(show.children("url").first().text()), ctx.url);
      if (!title || !url) return;

      const venue = clean(show.closest("venue").children("name").first().text()) || undefined;
      const dates = show
        .find("event date_time")
        .toArray()
        .map((node) => parseIsoInZone(clean($(node).text()), ctx.timeZone)?.date)
        .filter((date): date is Date => !!date)
        .sort((a, b) => a.getTime() - b.getTime());
      if (dates.length === 0) return;

      const description = clean(show.children("description").first().text().replace(/<[^>]+>/g, " "));
      const prices = show
        .find("face_price")
        .toArray()
        .map((node) => Number(clean($(node).text())))
        .filter((value) => Number.isFinite(value));
      const free = prices.length > 0 ? prices.every((value) => value === 0) : undefined;

      results.push({
        title,
        url,
        externalId: show.attr("id"),
        venue,
        categoryText: clean(show.children("event_category").first().text()) || undefined,
        summary: description ? description.slice(0, 600) : undefined,
        startsAt: dates[0],
        endsAt: dates.length > 1 ? dates[dates.length - 1] : null,
        allDay: false,
        free,
        priceText: free ? "Free" : prices.length ? `from €${Math.min(...prices)}` : undefined,
        imageUrl: absolute(clean(show.find('images url[size="medium"]').first().text()), ctx.url) ?? undefined,
      });
    });

    return results;
  },
};
