import { parseIcal } from "../extract";
import type { EventSourceAdapter } from "../types";

/**
 * Any iCalendar feed. Venues running The Events Calendar for WordPress publish
 * one at `<events page>/?ical=1`; it is the most reliable transport there is,
 * so prefer it whenever a venue offers it.
 */
export const icalAdapter: EventSourceAdapter = {
  key: "ical",
  label: "iCalendar feed",
  transport: "ical",
  notes: "Reads VEVENTs from an .ics feed. The source's list URL is the feed URL.",
  parse(body, ctx) {
    return parseIcal(body, ctx);
  },
};
