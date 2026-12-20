import { and, eq, isNotNull, lt, or, sql } from "drizzle-orm";

import { getDb } from "../db";
import { notifyPlaceFeedBroke } from "../places/health";
import { profileScope, sourceInScope } from "../profile";
import { events, scrapeRuns, sources, type EventCity, type Source } from "../db/schema";
import { fetchDocument } from "../scrapers/http";
import { robotsAllows } from "../scrapers/robots";
import { CITY_TIME_ZONES, classifyEvent, fingerprintEvent, looksFree } from "./classify";
import { clean } from "./extract";
import { getEventAdapter } from "./registry";
import { loadEventPrefs, scoreEvent } from "./score";
import type { EventSourceAdapter, ScrapedEvent } from "./types";

export type EventRunResult = {
  sourceId: string;
  name: string;
  status: "ok" | "error" | "skipped" | "not_modified";
  found: number;
  created: number;
  updated: number;
  duplicates: number;
  /** Pages robots.txt told us not to read. */
  blocked: number;
  durationMs: number;
  error?: string;
};

const ACCEPT: Record<EventSourceAdapter["transport"], string> = {
  html: "text/html,application/xhtml+xml",
  ical: "text/calendar,text/plain;q=0.9,*/*;q=0.5",
  xml: "application/xml,text/xml;q=0.9,*/*;q=0.5",
  rss: "application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.5",
};

const DAY = 86_400_000;

export function cityOf(source: Pick<Source, "configJson" | "country">): EventCity {
  const configured = source.configJson?.city?.toLowerCase();
  if (configured) return configured;
  return source.country === "DE" ? "berlin" : "dublin";
}

/** Tidies a parsed event and drops what is already over or has no name. */
function prepare(event: ScrapedEvent, now: Date, allFree: boolean): ScrapedEvent | null {
  const title = clean(event.title);
  if (!title || !event.url) return null;
  const lastMoment = event.endsAt ?? event.startsAt;
  if (lastMoment && lastMoment.getTime() < now.getTime() - DAY) return null;
  // A listing a year out is almost always a bad year guess.
  if (event.startsAt && event.startsAt.getTime() > now.getTime() + 400 * DAY) return null;

  const free = allFree || event.free === true || looksFree(event.priceText) || looksFree(title);
  return {
    ...event,
    title: title.slice(0, 300),
    venue: event.venue ? clean(event.venue).slice(0, 200) : undefined,
    summary: event.summary ? clean(event.summary).slice(0, 1000) : undefined,
    free,
    priceText: event.priceText ?? (free ? "Free" : undefined),
  };
}

/**
 * Reads one listing and reconciles its events.
 *
 * Same rules as the other pipelines: robots.txt first, one request per host
 * per second, events that vanish are archived rather than deleted, and an
 * event two listings carry is stored once with the second recorded.
 */
export async function runEventSource(
  source: Source,
  options: { force?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<EventRunResult> {
  const startedAt = new Date();
  const startedMs = Date.now();
  const db = getDb();
  const adapter = getEventAdapter(source.adapterKey);
  const base = { sourceId: source.id, name: source.name, duplicates: 0, blocked: 0 };

  if (!adapter) {
    return { ...base, status: "skipped", found: 0, created: 0, updated: 0, durationMs: 0 };
  }

  const config = { ...(adapter.defaultConfig ?? {}), ...(source.configJson ?? {}) };
  const city = cityOf(source);
  const timeZone =
    config.timeZone || CITY_TIME_ZONES[city] || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const listUrl = source.listUrl ?? source.url;
  const now = new Date();

  try {
    const pages = adapter.pages ? adapter.pages(listUrl, config, now) : [listUrl];
    const singlePage = pages.length === 1;
    const parsed: ScrapedEvent[] = [];
    let blocked = 0;
    let blockReason = "";
    let firstHeaders: { etag?: string | null; lastModified?: string | null } = {};
    let notModified = false;

    for (const [index, pageUrl] of pages.entries()) {
      const permission = await robotsAllows(pageUrl, options.fetchImpl);
      if (!permission.allowed) {
        blocked += 1;
        blockReason = permission.reason ?? "blocked by robots.txt";
        if (index === 0 && singlePage) throw new Error(permission.reason ?? "blocked by robots.txt");
        continue;
      }

      const conditional =
        singlePage && !options.force ? { etag: source.etag, lastModified: source.lastModified } : {};
      let result;
      try {
        result = await fetchDocument(
          pageUrl,
          { ...conditional, fetchImpl: options.fetchImpl },
          ACCEPT[adapter.transport],
        );
      } catch (error) {
        // One missing page must not sink the rest; a lone page's failure does.
        if (singlePage) throw error;
        continue;
      }
      if (index === 0) firstHeaders = { etag: result.etag, lastModified: result.lastModified };
      if (result.notModified) {
        notModified = true;
        continue;
      }
      parsed.push(
        ...adapter.parse(result.body, { url: pageUrl, city, timeZone, config, now }),
      );
    }

    if (blocked === pages.length) throw new Error(blockReason);

    if (notModified && singlePage) {
      db.update(sources)
        .set({ lastCheckedAt: startedAt, lastStatus: "ok", lastError: null })
        .where(eq(sources.id, source.id))
        .run();
      db.insert(scrapeRuns)
        .values({
          id: crypto.randomUUID(),
          sourceId: source.id,
          status: "skipped",
          startedAt,
          finishedAt: new Date(),
          durationMs: Date.now() - startedMs,
        })
        .run();
      return {
        ...base,
        blocked,
        status: "not_modified",
        found: 0,
        created: 0,
        updated: 0,
        durationMs: Date.now() - startedMs,
      };
    }

    const prepared = parsed
      .map((event) => prepare(event, now, adapter.allFree ?? false))
      .filter((event): event is ScrapedEvent => !!event);
    // The same page listed twice (a film on several days' pages) becomes one
    // row that runs from the earliest start to the latest end.
    const byUrl = new Map<string, ScrapedEvent>();
    for (const event of prepared) {
      const earlier = byUrl.get(event.url);
      if (!earlier) {
        byUrl.set(event.url, event);
        continue;
      }
      const starts = [earlier.startsAt, event.startsAt].filter((date): date is Date => !!date);
      const ends = [earlier.endsAt ?? earlier.startsAt, event.endsAt ?? event.startsAt].filter(
        (date): date is Date => !!date,
      );
      const startsAt = starts.length ? new Date(Math.min(...starts.map((date) => date.getTime()))) : null;
      const endsAt = ends.length ? new Date(Math.max(...ends.map((date) => date.getTime()))) : null;
      byUrl.set(event.url, {
        ...event,
        startsAt,
        endsAt: endsAt && startsAt && endsAt.getTime() > startsAt.getTime() ? endsAt : null,
        allDay: startsAt && earlier.startsAt?.getTime() === startsAt.getTime() ? earlier.allDay : event.allDay,
      });
    }
    const unique = [...byUrl.values()];

    let created = 0;
    let updated = 0;
    let duplicates = 0;

    const prefs = loadEventPrefs();

    db.transaction((tx) => {
      for (const event of unique) {
        const fingerprint = fingerprintEvent(event.title, city, event.startsAt, timeZone);
        const kind = classifyEvent(event);
        const fit = scoreEvent({ ...event, kind, sourceFocus: config.focus }, prefs);
        const values = {
          title: event.title,
          city,
          venue: event.venue ?? null,
          summary: event.summary ?? null,
          kind,
          categoryText: event.categoryText ?? null,
          startsAt: event.startsAt ?? null,
          endsAt: event.endsAt ?? null,
          allDay: event.allDay ?? false,
          dateText: event.dateText ?? null,
          priceText: event.priceText ?? null,
          free: event.free ?? false,
          priceMin: fit.priceMin,
          score: fit.score,
          scoreReasons: fit.reasons,
          imageUrl: event.imageUrl ?? null,
          fingerprint,
        };

        const existing = tx
          .select({ id: events.id })
          .from(events)
          .where(and(eq(events.sourceId, source.id), eq(events.url, event.url)))
          .get();

        if (existing) {
          tx.update(events)
            .set({ ...values, archived: false, lastSeenAt: now, updatedAt: now })
            .where(eq(events.id, existing.id))
            .run();
          updated += 1;
          continue;
        }

        const twin = tx
          .select({ id: events.id, alsoSeenOn: events.alsoSeenOn })
          .from(events)
          .where(and(eq(events.fingerprint, fingerprint), eq(events.archived, false)))
          .get();
        if (twin) {
          const merged = [...(twin.alsoSeenOn ?? []), { sourceId: source.id, url: event.url }].filter(
            (entry, index, all) => all.findIndex((other) => other.url === entry.url) === index,
          );
          tx.update(events).set({ alsoSeenOn: merged, lastSeenAt: now }).where(eq(events.id, twin.id)).run();
          duplicates += 1;
          continue;
        }

        tx.insert(events)
          .values({
            id: crypto.randomUUID(),
            sourceId: source.id,
            externalId: event.externalId ?? null,
            url: event.url,
            ...values,
            firstSeenAt: now,
            lastSeenAt: now,
          })
          .run();
        created += 1;
      }

      // Unseen this run → taken down. But a run that found nothing at all is
      // far more likely a changed page layout than an empty city, so it keeps
      // what is stored and the zero shows up in the source's health instead.
      if (unique.length > 0) {
        tx.update(events)
          .set({ archived: true, updatedAt: now })
          .where(
            and(
              eq(events.sourceId, source.id),
              eq(events.archived, false),
              eq(events.starred, false),
              lt(events.lastSeenAt, startedAt),
            ),
          )
          .run();
      }
    });

    db.update(sources)
      .set({
        lastCheckedAt: now,
        lastStatus: "ok",
        lastError: unique.length === 0 ? "read the page but found no events — the layout may have changed" : null,
        etag: singlePage ? (firstHeaders.etag ?? source.etag) : source.etag,
        lastModified: singlePage ? (firstHeaders.lastModified ?? source.lastModified) : source.lastModified,
        updatedAt: now,
      })
      .where(eq(sources.id, source.id))
      .run();

    db.insert(scrapeRuns)
      .values({
        id: crypto.randomUUID(),
        sourceId: source.id,
        status: "ok",
        found: unique.length,
        created,
        updated,
        startedAt,
        finishedAt: new Date(),
        durationMs: Date.now() - startedMs,
      })
      .run();

    return {
      ...base,
      blocked,
      status: "ok",
      found: unique.length,
      created,
      updated,
      duplicates,
      durationMs: Date.now() - startedMs,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    db.update(sources)
      .set({ lastCheckedAt: startedAt, lastStatus: "error", lastError: message })
      .where(eq(sources.id, source.id))
      .run();

    // A feed the person added that was working and now isn't: say so once.
    notifyPlaceFeedBroke(source, message);
    db.insert(scrapeRuns)
      .values({
        id: crypto.randomUUID(),
        sourceId: source.id,
        status: "error",
        error: message,
        startedAt,
        finishedAt: new Date(),
        durationMs: Date.now() - startedMs,
      })
      .run();
    return {
      ...base,
      status: "error",
      found: 0,
      created: 0,
      updated: 0,
      durationMs: Date.now() - startedMs,
      error: message,
    };
  }
}

/** Every enabled listing, one at a time. */
export async function refreshAllEventSources(
  options: { force?: boolean; sourceId?: string } = {},
): Promise<EventRunResult[]> {
  const db = getDb();
  const rows = options.sourceId
    ? db.select().from(sources).where(eq(sources.id, options.sourceId)).all()
    : db
        .select()
        .from(sources)
        .where(and(eq(sources.kind, "event_listing"), eq(sources.enabled, true)))
        .all();

  // Listings in countries the person didn't choose are not read.
  const { countries } = profileScope();
  const results: EventRunResult[] = [];
  for (const source of rows) {
    if (!source.adapterKey) continue;
    if (!options.sourceId && !sourceInScope({ disciplines: null, countries }, source)) continue;
    results.push(await runEventSource(source, options));
  }
  return results;
}

/** Archives events that have finished (a day's grace), unless starred. */
export function archivePastEvents(now = new Date()): number {
  const cutoff = new Date(now.getTime() - DAY);
  const result = getDb()
    .update(events)
    .set({ archived: true, updatedAt: now })
    .where(
      and(
        eq(events.archived, false),
        eq(events.starred, false),
        or(
          and(isNotNull(events.endsAt), lt(events.endsAt, cutoff)),
          and(sql`${events.endsAt} is null`, isNotNull(events.startsAt), lt(events.startsAt, cutoff)),
        ),
      ),
    )
    .run();
  return result.changes;
}

/** Re-scores every stored event, e.g. after the Events settings change. */
export function rescoreAllEvents(): number {
  const db = getDb();
  const prefs = loadEventPrefs();
  const focusBySource = new Map(
    db
      .select({ id: sources.id, config: sources.configJson })
      .from(sources)
      .where(eq(sources.kind, "event_listing"))
      .all()
      .map((row) => [row.id, row.config?.focus]),
  );
  const rows = db.select().from(events).where(eq(events.archived, false)).all();
  db.transaction((tx) => {
    for (const row of rows) {
      // Vocabulary improves over time, so the kind is recomputed too.
      const kind = classifyEvent(row);
      const fit = scoreEvent(
        { ...row, kind, sourceFocus: row.sourceId ? focusBySource.get(row.sourceId) : undefined },
        prefs,
      );
      tx.update(events)
        .set({ kind, score: fit.score, scoreReasons: fit.reasons, priceMin: fit.priceMin })
        .where(eq(events.id, row.id))
        .run();
    }
  });
  return rows.length;
}
