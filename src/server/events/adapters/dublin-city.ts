import { extractCards, extractJsonLdEvents } from "../extract";
import type { EventSourceAdapter } from "../types";

/**
 * Dublin City Council's events listing (Drupal): library events, markets,
 * Christmas programming, exhibitions. No feed is offered, so the listing pages
 * are read as cards keyed on `/events/<slug>` links. Pages are zero-indexed
 * (`?page=0`, `?page=1`…).
 */
export const dublinCityAdapter: EventSourceAdapter = {
  key: "dublin_city_events",
  label: "Dublin City Council events",
  transport: "html",
  notes: "Reads /events?page=0..N. Cards are found by their /events/<slug> links, not CSS classes.",
  defaultConfig: { pages: "3" },
  pages(listUrl, config) {
    const count = Math.max(1, Math.min(6, Number(config.pages) || 3));
    return Array.from({ length: count }, (_, page) => {
      const url = new URL(listUrl);
      url.searchParams.set("page", String(page));
      return url.toString();
    });
  },
  parse(body, ctx) {
    const structured = extractJsonLdEvents(body, ctx);
    if (structured.length > 0) return structured;
    return extractCards(body, ctx, {
      linkPattern: /^\/events\/(?!\?)[^/]+\/?$/,
      categoryLines: /^(christmas|library event|market|exhibition|music|family|talk|workshop|festival)s?$/i,
    });
  },
};
