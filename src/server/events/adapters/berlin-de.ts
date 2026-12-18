import { extractCards, extractJsonLdEvents } from "../extract";
import type { EventSourceAdapter } from "../types";

const MONTH_SLUGS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

/**
 * berlin.de, the city's official portal, in English: the weekend tips and the
 * "Events in <month>" pages for this month and the next. Teasers link to event
 * pages ending in `.en.html` or a ticket page ending in a UUID, with a date
 * line such as "December 17 - 20, 2026".
 */
export const berlinDeAdapter: EventSourceAdapter = {
  key: "berlin_de_events",
  label: "berlin.de events (English)",
  transport: "html",
  notes:
    "Reads /en/weekend-tips/ and /en/events/<month>/ for this month and next. Undated teasers are kept with no date.",
  defaultConfig: { months: "2" },
  pages(listUrl, config, now) {
    const origin = new URL(listUrl).origin;
    const months = Math.max(1, Math.min(3, Number(config.months) || 2));
    const berlinMonth = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", month: "numeric" }).format(now),
    ) - 1;
    const pages = [`${origin}/en/weekend-tips/`];
    for (let offset = 0; offset < months; offset += 1) {
      pages.push(`${origin}/en/events/${MONTH_SLUGS[(berlinMonth + offset) % 12]}/`);
    }
    return pages;
  },
  parse(body, ctx) {
    const structured = extractJsonLdEvents(body, ctx);
    if (structured.length > 0) return structured;
    return extractCards(body, ctx, {
      linkPattern:
        /^\/en\/(?!weekend-tips)[^?#]+(?:\.en\.html|-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?)$/i,
      ignoreLines: /^(date not yet known|tickets?|more)$/i,
    });
  },
};
