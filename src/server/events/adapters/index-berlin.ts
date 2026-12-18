import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";

import { parseEventDate, zonedDate, zonedParts } from "../dates";
import { absolute, clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

const DAY_HEADING =
  /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday),?\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}$/i;

const TYPE_LINE =
  /^(opening|talk|performance|screening|auction|finissage|reading|tour|concert|event|workshop|festival|launch|book launch|conversation|panel|lecture|party|open studio|open studios|presentation|symposium|listening session)\b/i;

const EVENT_PATH = /^\/events\/list\/\d+\/[^/.]+\/?$/;

type Token =
  | { type: "day"; text: string }
  | { type: "link"; href: string; text: string }
  | { type: "text"; text: string };

/** Times like "4–8pm", "11am–8pm", "7pm", "19:00". */
function readTimes(line: string): { start?: [number, number]; end?: [number, number] } {
  const range = line.match(
    /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*[–-]\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)/i,
  );
  const to24 = (hour: number, meridiem: string | undefined) => {
    if (!meridiem) return hour;
    const lower = meridiem.toLowerCase();
    if (lower === "pm" && hour < 12) return hour + 12;
    if (lower === "am" && hour === 12) return 0;
    return hour;
  };
  if (range) {
    const endHour = to24(Number(range[4]), range[6]);
    let startHour = to24(Number(range[1]), range[3] ?? range[6]);
    // "11–2pm": the start is in the morning.
    if (!range[3] && startHour > endHour) startHour -= 12;
    return {
      start: [startHour, Number(range[2] ?? 0)],
      end: [endHour, Number(range[5] ?? 0)],
    };
  }
  const single = line.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)/i) ?? line.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (single) return { start: [to24(Number(single[1]), single[3]), Number(single[2] ?? 0)] };
  return {};
}

/**
 * INDEX Berlin's events list: openings, talks and performances across Berlin
 * galleries, institutions and project spaces, under day headings such as
 * "Sunday, December 13". Each entry links artists and title to
 * `/events/list/<id>/<slug>`, then gives the venue and a line like
 * "Opening 4–8pm". The page is read in document order, so it does not depend
 * on the site's CSS classes.
 */
export const indexBerlinAdapter: EventSourceAdapter = {
  key: "index_berlin",
  label: "INDEX Berlin events",
  transport: "html",
  notes: "Reads /events/list/ in document order: day headings, then each event's links and lines.",
  parse(body, ctx) {
    const $ = cheerio.load(body);
    const tokens: Token[] = [];

    const walk = (nodes: AnyNode[]) => {
      for (const node of nodes) {
        if (node.type === "text") {
          const text = clean((node as unknown as { data: string }).data);
          if (text) {
            if (DAY_HEADING.test(text)) tokens.push({ type: "day", text });
            else tokens.push({ type: "text", text });
          }
          continue;
        }
        if (node.type !== "tag") continue;
        const element = $(node);
        if (element.is("script, style, noscript")) continue;
        if (element.is("a[href]")) {
          const href = element.attr("href") ?? "";
          const text = clean(element.text());
          tokens.push({ type: "link", href, text });
          continue;
        }
        const own = clean(element.text());
        if (DAY_HEADING.test(own) && element.children().length <= 2) {
          tokens.push({ type: "day", text: own });
          continue;
        }
        walk(element.contents().toArray());
      }
    };
    walk($("body").contents().toArray());

    const results: ScrapedEvent[] = [];
    type Day = { year: number; month: number; day: number };
    let day: Day | null = null;
    let current: { href: string; links: string[]; lines: string[]; day: Day | null } | null = null;

    const finish = () => {
      if (!current || !current.day) return;
      const url = absolute(current.href, ctx.url);
      const links = [...new Set(current.links.filter(Boolean))];
      if (!url || links.length === 0) return;
      const title = links.length > 1 ? `${links[0]}: ${links[links.length - 1]}` : links[0];
      const typeLine = current.lines.find((line) => TYPE_LINE.test(line));
      const venue = current.lines.find((line) => line !== typeLine && line.length <= 80 && !/^(tour|cal)$/i.test(line));
      const times = typeLine ? readTimes(typeLine) : {};
      const { year, month, day: date } = current.day;
      results.push({
        title,
        url,
        venue,
        categoryText: typeLine?.match(TYPE_LINE)?.[0],
        startsAt: zonedDate(ctx.timeZone, year, month, date, times.start?.[0] ?? 0, times.start?.[1] ?? 0),
        endsAt: times.end ? zonedDate(ctx.timeZone, year, month, date, times.end[0], times.end[1]) : null,
        allDay: !times.start,
        // Gallery openings in Berlin are free to walk into.
        free: typeLine ? /^opening\b/i.test(typeLine) : false,
        priceText: typeLine && /^opening\b/i.test(typeLine) ? "Free" : undefined,
        summary: typeLine,
      });
    };

    for (const token of tokens) {
      if (token.type === "day") {
        finish();
        current = null;
        const parsed = parseEventDate(token.text, ctx.timeZone, ctx.now);
        day = parsed ? zonedParts(ctx.timeZone, parsed.start) : null;
        continue;
      }
      if (token.type === "link") {
        let path = "";
        try {
          path = new URL(token.href, ctx.url).pathname;
        } catch {
          continue;
        }
        if (!EVENT_PATH.test(path)) continue; // "Tour", ".ics", venue links
        if (current && current.href === path) {
          current.links.push(token.text);
          continue;
        }
        finish();
        current = { href: path, links: [token.text], lines: [], day };
        continue;
      }
      if (current && current.lines.length < 6) current.lines.push(token.text);
    }
    finish();

    return results;
  },
};
