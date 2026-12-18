import type { JobBoardAdapter, ScrapedJob, SourceAdapter, ScrapedOpportunity } from "../scrapers/types";
import type { EventSourceAdapter, ScrapedEvent } from "../events/types";
import { fetchDocument } from "../scrapers/http";
import { robotsAllows } from "../scrapers/robots";
import { parseIcal } from "../events/extract";
import { inferRemote } from "../jobs/normalise";
import { filterByWords, looksLikeFeed, parseFeed } from "./feed";
import type { DocumentResult, FetchContext } from "../scrapers/types";

/**
 * Adapters for feeds a person added under Settings → My places. One reader
 * serves every place: it checks robots.txt, asks politely (conditional GET,
 * one request a second per host) and reads RSS or Atom — plus iCal for events.
 * There is no code for any particular site here, on purpose.
 */

const ACCEPT = "application/rss+xml,application/atom+xml,text/calendar,application/xml;q=0.9,text/xml;q=0.9,*/*;q=0.5";

/** Robots-checked fetch of a feed. A refusal is an error, which flags the source. */
export async function fetchPlaceFeed(
  url: string | undefined,
  ctx: FetchContext,
): Promise<DocumentResult> {
  if (!url) throw new Error("No feed address is saved for this link.");
  const permission = await robotsAllows(url, ctx.fetchImpl);
  if (!permission.allowed) throw new Error(permission.reason ?? "robots.txt does not allow reading this feed");
  const result = await fetchDocument(url, ctx, ACCEPT);
  if (!result.notModified && !looksLikeFeed(result.body) && !/BEGIN:VCALENDAR/i.test(result.body.slice(0, 4000))) {
    throw new Error("The address answered, but it isn't an RSS, Atom or iCal feed.");
  }
  return result;
}

/** Funding and training calls (any link under Funding or Training). */
export const placeFeedAdapter: SourceAdapter = {
  key: "place_feed",
  label: "Feed from My places",
  notes: "Reads titles and links from an RSS or Atom feed. Deadlines are not in feeds, so open each call to check.",
  fetch(ctx, config) {
    return fetchPlaceFeed(config?.feedUrl, ctx).then((result) => ({
      html: result.body,
      etag: result.etag,
      lastModified: result.lastModified,
      notModified: result.notModified,
    }));
  },
  parse(body, pageUrl, config): ScrapedOpportunity[] {
    const training = config?.linkKind === "training";
    return filterByWords(parseFeed(body, pageUrl), config?.words).map((item) => ({
      title: item.title,
      url: item.url,
      kind: training ? "training" : "other",
      summary: item.summary || undefined,
      status: "open",
      // Feeds carry the date a call was posted, not when it closes.
      deadlineNote: undefined,
      closesAt: null,
      confidence: 0.3,
    }));
  },
};

export const placeFeedJobsAdapter: JobBoardAdapter = {
  key: "place_feed_jobs",
  label: "Job feed from My places",
  transport: "rss",
  focus: "arts",
  notes: "Reads job titles, links and descriptions from an RSS or Atom feed you chose.",
  fetch(ctx, config) {
    return fetchPlaceFeed(config.feedUrl, ctx);
  },
  parse(body, board): ScrapedJob[] {
    const country = (board.config.country || "OTHER").toUpperCase();
    return filterByWords(parseFeed(body, board.config.feedUrl || board.url), board.config.words).map((item) => ({
      externalId: item.id,
      title: item.title,
      employer: item.author || undefined,
      url: item.url,
      country,
      city: board.config.placeName || undefined,
      remote: inferRemote(`${item.title} ${item.summary}`),
      postedAt: item.published,
      description: item.summary || undefined,
    }));
  },
};

export const placeFeedEventsAdapter: EventSourceAdapter = {
  key: "place_feed_events",
  label: "Event feed from My places",
  transport: "rss",
  notes:
    "Reads an iCalendar (.ics) feed, which has real dates, or an RSS/Atom feed, whose items carry no event date and so show under All dates.",
  parse(body, ctx): ScrapedEvent[] {
    if (/BEGIN:VCALENDAR/i.test(body.slice(0, 4000))) {
      const words = ctx.config.words;
      const events = parseIcal(body, ctx);
      if (!words) return events;
      return events.filter((event) =>
        filterByWords(
          [{ id: event.url, title: event.title, url: event.url, summary: event.summary ?? "", published: null, author: "", categories: [] }],
          words,
        ).length > 0,
      );
    }
    if (!looksLikeFeed(body)) {
      throw new Error("The address answered, but it isn't an RSS, Atom or iCal feed.");
    }
    return filterByWords(parseFeed(body, ctx.url), ctx.config.words).map((item) => ({
      title: item.title,
      url: item.url,
      summary: item.summary || undefined,
      externalId: item.id,
    }));
  },
};
