import { extractCards, extractJsonLdEvents } from "../extract";
import type { EventSourceAdapter } from "../types";

/**
 * Dublin.ie "What's On", the city's visitor listing: gigs, comedy, theatre,
 * markets, festivals. Cards link to `/whats-on/listings/<slug>/` and carry the
 * venue and a date line such as "Fri 20th Nov - Thu 31st Dec".
 */
export const dublinIeAdapter: EventSourceAdapter = {
  key: "dublin_ie_whats_on",
  label: "Dublin.ie What's On",
  transport: "html",
  notes: "Reads the What's On page as cards keyed on /whats-on/listings/<slug>/ links.",
  parse(body, ctx) {
    const structured = extractJsonLdEvents(body, ctx);
    if (structured.length > 0) return structured;
    return extractCards(body, ctx, {
      linkPattern: /^\/whats-on\/listings\/[^/]+\/?$/,
    });
  },
};
