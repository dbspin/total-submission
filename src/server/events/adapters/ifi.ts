import * as cheerio from "cheerio";

import { dayKey, parseEventDate, zonedDate, zonedParts } from "../dates";
import { absolute, clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

const DAYS_AHEAD = 14;

/**
 * Irish Film Institute, Dublin. Its "What's on" page shows one day at a time
 * (`/whats-on?date=YYYY-MM-DD`), so `pages()` asks for the next fortnight and
 * the run folds a film's days into one row: first showing to last showing.
 *
 * Only the title, the days and times, and the link are kept. The page's
 * synopsis, notes and posters are the IFI's own writing and stay on its site.
 */
export const ifiAdapter: EventSourceAdapter = {
  key: "ifi_whats_on",
  label: "IFI Dublin (films showing)",
  transport: "html",
  notes: "Reads the next 14 days of What's On; keeps title, dates, times and the link only.",
  pages(listUrl, _config, now) {
    const base = new URL(listUrl);
    const zone = "Europe/Dublin";
    const { year, month, day } = zonedParts(zone, now);
    const pages: string[] = [];
    for (let offset = 0; offset < DAYS_AHEAD; offset += 1) {
      const date = zonedDate(zone, year, month, day + offset, 12);
      base.search = `?date=${dayKey(zone, date)}`;
      pages.push(base.toString());
    }
    return pages;
  },
  parse(body, ctx) {
    const $ = cheerio.load(body);
    const heading = clean($(".current-date h2").first().text());
    const parsed = parseEventDate(heading, ctx.timeZone, ctx.now);
    if (!parsed) return [];
    const { year, month, day } = zonedParts(ctx.timeZone, parsed.start);

    const results: ScrapedEvent[] = [];
    $("article.screening-card").each((_, element) => {
      const card = $(element);
      const title = clean(card.find(".screening-card__title").first().text());
      const href = card.find("a.button[href^='/films/']").first().attr("href");
      const url = absolute(href?.split("?")[0], ctx.url);
      if (!title || !url) return;

      const times = card
        .find(".screening-card__time")
        .toArray()
        .map((node) => clean($(node).text()))
        .map((text) => /^(\d{1,2}):(\d{2})$/.exec(text))
        .filter((match): match is RegExpExecArray => !!match)
        .map((match) => zonedDate(ctx.timeZone, year, month, day, Number(match[1]), Number(match[2])))
        .sort((a, b) => a.getTime() - b.getTime());
      if (times.length === 0) return;

      results.push({
        title,
        url,
        venue: "IFI, Eustace Street",
        categoryText: "Film",
        startsAt: times[0],
        endsAt: times[times.length - 1],
        allDay: false,
      });
    });
    return results;
  },
};
