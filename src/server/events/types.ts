import type { EventCity } from "../db/schema";
import type { DocumentResult, FetchContext } from "../scrapers/types";

/** One event as a listing describes it, before it touches the database. */
export type ScrapedEvent = {
  title: string;
  /** Absolute URL of the event's own page. Doubles as the per-source identity. */
  url: string;
  externalId?: string;
  venue?: string;
  summary?: string;
  /** The listing's own category label, verbatim. */
  categoryText?: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
  allDay?: boolean;
  /** Verbatim date text, kept so an unsure parse can be checked by eye. */
  dateText?: string;
  priceText?: string;
  free?: boolean;
  imageUrl?: string;
};

export type EventParseContext = {
  /** The page that was fetched; relative links resolve against it. */
  url: string;
  city: EventCity;
  timeZone: string;
  config: Record<string, string>;
  now: Date;
};

export type EventSourceAdapter = {
  key: string;
  label: string;
  transport: "html" | "ical" | "xml" | "rss";
  notes?: string;
  /** Every event from this source is free to attend. */
  allFree?: boolean;
  defaultConfig?: Record<string, string>;
  /**
   * The pages to read, in order. The first is fetched conditionally (ETag),
   * the rest plainly. Defaults to the source's list URL.
   */
  pages?(listUrl: string, config: Record<string, string>, now: Date): string[];
  parse(body: string, ctx: EventParseContext): ScrapedEvent[];
};

export type { DocumentResult, FetchContext };
