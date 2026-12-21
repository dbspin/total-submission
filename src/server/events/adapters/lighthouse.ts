import * as cheerio from "cheerio";

import { zonedDate, zonedParts } from "../dates";
import { absolute, clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Wed 30 Dec" plus "11:45" → an instant, the year being the next one that fits. */
function showing(day: string, time: string, zone: string, now: Date): Date | null {
  const match = /(\d{1,2})\s+([A-Za-z]{3})/.exec(day);
  const month = match ? MONTHS.indexOf(match[2].toLowerCase()) : -1;
  if (!match || month < 0) return null;
  const clock = /(\d{1,2}):(\d{2})/.exec(time);
  const today = zonedParts(zone, now);
  let year = today.year;
  // The page shows no year. A date more than a month behind today is next year's.
  const guess = zonedDate(zone, year, month, Number(match[1]));
  if (guess.getTime() < now.getTime() - 31 * 86_400_000) year += 1;
  return zonedDate(zone, year, month, Number(match[1]), clock ? Number(clock[1]) : 0, clock ? Number(clock[2]) : 0);
}

/**
 * Light House Cinema, Dublin: the "new releases" and "coming soon" pages. Each
 * film card lists its days and times, so a film becomes one row from its first
 * showing to its last. Both pages carry the same card markup.
 *
 * Only the title, the days and times and the link are kept; synopses and
 * posters stay on the cinema's site.
 */
export const lighthouseAdapter: EventSourceAdapter = {
  key: "lighthouse_cinema",
  label: "Light House Cinema Dublin (new releases)",
  transport: "html",
  notes: "Reads /films/new-release-movies and /films/coming-soon; keeps title, dates, times and the link only.",
  pages(listUrl) {
    const origin = new URL(listUrl).origin;
    return [`${origin}/films/new-release-movies`, `${origin}/films/coming-soon`];
  },
  parse(body, ctx) {
    const $ = cheerio.load(body);
    const results: ScrapedEvent[] = [];

    $(".now-showing .film").each((_, element) => {
      const card = $(element);
      const link = card.find("h3 a[href*='/film/']").first();
      const title = clean(link.text());
      const url = absolute(link.attr("href")?.split("#")[0], ctx.url);
      if (!title || !url) return;

      const instants: Date[] = [];
      card.find(".nsp-day").each((__, dayNode) => {
        const dayEl = $(dayNode);
        const day = clean(dayEl.find("strong").first().text());
        dayEl.find(".time a").each((___, timeNode) => {
          const date = showing(day, clean($(timeNode).text()), ctx.timeZone, ctx.now);
          if (date) instants.push(date);
        });
      });
      if (instants.length === 0) return;
      instants.sort((a, b) => a.getTime() - b.getTime());

      results.push({
        title,
        url,
        venue: "Light House Cinema, Smithfield",
        categoryText: "Film",
        startsAt: instants[0],
        endsAt: instants[instants.length - 1],
        allDay: false,
      });
    });
    return results;
  },
};
