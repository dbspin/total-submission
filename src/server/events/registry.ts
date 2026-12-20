import { artAtBerlinAdapter } from "./adapters/artatberlin";
import { berlinDeAdapter } from "./adapters/berlin-de";
import { cardsAdapter } from "./adapters/cards";
import { dublinCityAdapter } from "./adapters/dublin-city";
import { dublinEventGuideAdapter } from "./adapters/dublin-event-guide";
import { dublinIeAdapter } from "./adapters/dublin-ie";
import { ifiAdapter } from "./adapters/ifi";
import { icalAdapter } from "./adapters/ical";
import { indexBerlinAdapter } from "./adapters/index-berlin";
import { lighthouseAdapter } from "./adapters/lighthouse";
import { ticketsolveAdapter } from "./adapters/ticketsolve";
import { yorckAdapter } from "./adapters/yorck";
import { placeFeedEventsAdapter } from "../feeds/adapters";
import type { EventSourceAdapter } from "./types";

/** Event listing adapters, addressable by `sources.adapter_key`. */
export const EVENT_ADAPTERS: Record<string, EventSourceAdapter> = {
  dublin_city_events: dublinCityAdapter,
  dublin_ie_whats_on: dublinIeAdapter,
  dublin_event_guide: dublinEventGuideAdapter,
  berlin_de_events: berlinDeAdapter,
  ticketsolve: ticketsolveAdapter,
  ical: icalAdapter,
  cards: cardsAdapter,
  index_berlin: indexBerlinAdapter,
  artatberlin_rss: artAtBerlinAdapter,
  ifi_whats_on: ifiAdapter,
  lighthouse_cinema: lighthouseAdapter,
  yorck_kinos: yorckAdapter,
  place_feed_events: placeFeedEventsAdapter,
};

export function getEventAdapter(key: string | null | undefined): EventSourceAdapter | null {
  if (!key) return null;
  return EVENT_ADAPTERS[key] ?? null;
}

export const EVENT_ADAPTER_KEYS = Object.keys(EVENT_ADAPTERS);
