import { createHash } from "node:crypto";

import { and, eq, lt, ne } from "drizzle-orm";

import { getDb } from "../db";
import { opportunities, scrapeRuns, sources, type Source } from "../db/schema";
import { notify } from "../notify";
import { profileScope, sourceInScope } from "../profile";
import { getAdapter } from "./registry";
import type { ScrapedOpportunity } from "./types";

export type SourceRunResult = {
  sourceId: string;
  name: string;
  status: "ok" | "error" | "skipped" | "not_modified";
  found: number;
  created: number;
  updated: number;
  closed: number;
  durationMs: number;
  error?: string;
};

function fingerprint(item: ScrapedOpportunity): string {
  return createHash("sha256")
    .update(
      [
        item.title,
        item.summary ?? "",
        item.status,
        item.closesAt?.toISOString() ?? "",
        item.deadlineNote ?? "",
      ].join("|"),
    )
    .digest("hex")
    .slice(0, 32);
}

/**
 * Fetches one source and reconciles its opportunities.
 *
 * Rules that matter:
 *  - unchanged pages cost a 304, so this is safe to run daily;
 *  - an opportunity that vanishes from a page is marked closed, never deleted;
 *  - bulk imports produce one summary notification, not forty banners.
 */
export async function runSource(
  source: Source,
  options: { force?: boolean; quiet?: boolean } = {},
): Promise<SourceRunResult> {
  const startedAt = new Date();
  const startedMs = Date.now();
  const db = getDb();
  const adapter = getAdapter(source.adapterKey);

  if (!adapter) {
    return {
      sourceId: source.id,
      name: source.name,
      status: "skipped",
      found: 0,
      created: 0,
      updated: 0,
      closed: 0,
      durationMs: 0,
    };
  }

  try {
    const response = await adapter.fetch(
      { etag: source.etag, lastModified: source.lastModified },
      source.configJson ?? {},
    );

    if (response.notModified && !options.force) {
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
        sourceId: source.id,
        name: source.name,
        status: "not_modified",
        found: 0,
        created: 0,
        updated: 0,
        closed: 0,
        durationMs: Date.now() - startedMs,
      };
    }

    const items = adapter.parse(response.html, source.listUrl ?? source.url, source.configJson ?? {});
    const now = new Date();
    const createdTitles: string[] = [];
    let updated = 0;

    db.transaction((tx) => {
      for (const item of items) {
        const hash = fingerprint(item);
        const existing = tx
          .select()
          .from(opportunities)
          .where(and(eq(opportunities.sourceId, source.id), eq(opportunities.url, item.url)))
          .get();

        if (existing) {
          if (existing.contentHash !== hash) updated += 1;
          tx.update(opportunities)
            .set({
              title: item.title,
              status: item.status,
              summary: item.summary ?? existing.summary,
              closesAt: item.closesAt ?? existing.closesAt,
              deadlineNote: item.deadlineNote ?? existing.deadlineNote,
              confidence: item.confidence,
              disciplines:
                item.disciplines && item.disciplines.length > 0
                  ? item.disciplines
                  : existing.disciplines,
              contentHash: hash,
              lastSeenAt: now,
              updatedAt: now,
            })
            .where(eq(opportunities.id, existing.id))
            .run();
          continue;
        }

        tx.insert(opportunities)
          .values({
            id: crypto.randomUUID(),
            sourceId: source.id,
            title: item.title,
            kind: item.kind,
            disciplines: item.disciplines ?? [],
            summary: item.summary ?? null,
            status: item.status,
            opensAt: item.opensAt ?? null,
            closesAt: item.closesAt ?? null,
            deadlineNote: item.deadlineNote ?? null,
            eligibilityMd: item.eligibilityMd ?? null,
            url: item.url,
            confidence: item.confidence,
            contentHash: hash,
            firstSeenAt: now,
            lastSeenAt: now,
          })
          .run();
        createdTitles.push(item.title);
      }

      // Anything still marked open but not seen in this run has closed.
      tx.update(opportunities)
        .set({ status: "closed", updatedAt: now })
        .where(
          and(
            eq(opportunities.sourceId, source.id),
            eq(opportunities.status, "open"),
            lt(opportunities.lastSeenAt, startedAt),
          ),
        )
        .run();
    });

    db.update(sources)
      .set({
        lastCheckedAt: now,
        lastStatus: "ok",
        lastError: null,
        etag: response.etag ?? source.etag,
        lastModified: response.lastModified ?? source.lastModified,
        updatedAt: now,
      })
      .where(eq(sources.id, source.id))
      .run();

    db.insert(scrapeRuns)
      .values({
        id: crypto.randomUUID(),
        sourceId: source.id,
        status: "ok",
        found: items.length,
        created: createdTitles.length,
        updated,
        startedAt,
        finishedAt: new Date(),
        durationMs: Date.now() - startedMs,
      })
      .run();

    if (!options.quiet && createdTitles.length > 0) {
      notify({
        kind: "new_opportunity",
        title:
          createdTitles.length === 1
            ? `${source.name}: new opportunity`
            : `${source.name}: ${createdTitles.length} new opportunities`,
        body:
          createdTitles.length <= 3
            ? createdTitles.join(" · ")
            : `${createdTitles.slice(0, 3).join(" · ")} and ${createdTitles.length - 3} more`,
        url: "/research",
        entityType: "source",
        entityId: source.id,
      });
    }

    return {
      sourceId: source.id,
      name: source.name,
      status: "ok",
      found: items.length,
      created: createdTitles.length,
      updated,
      closed: 0,
      durationMs: Date.now() - startedMs,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const previousStatus = source.lastStatus;

    db.update(sources)
      .set({ lastCheckedAt: startedAt, lastStatus: "error", lastError: message })
      .where(eq(sources.id, source.id))
      .run();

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

    // Only shout when a previously healthy source breaks, so a permanently dead
    // site does not generate a notification every night.
    if (previousStatus === "ok" && !options.quiet) {
      notify({
        kind: "scrape_error",
        title: `${source.name}: check failed`,
        body: `${message} — the page may have changed. Opportunities already stored are untouched.`,
        entityType: "source",
        entityId: source.id,
      });
    }

    return {
      sourceId: source.id,
      name: source.name,
      status: "error",
      found: 0,
      created: 0,
      updated: 0,
      closed: 0,
      durationMs: Date.now() - startedMs,
      error: message,
    };
  }
}

/** Runs every enabled source that has an adapter, one at a time. */
export async function refreshAllSources(
  options: { sourceId?: string; force?: boolean; quiet?: boolean } = {},
): Promise<SourceRunResult[]> {
  const db = getDb();
  const rows = options.sourceId
    ? db.select().from(sources).where(eq(sources.id, options.sourceId)).all()
    : db
        .select()
        .from(sources)
        .where(
          and(
            eq(sources.enabled, true),
            ne(sources.kind, "job_board"),
            ne(sources.kind, "event_listing"),
          ),
        )
        .all();

  // Only sources for the person's art forms and countries are read.
  const scope = profileScope();
  const results: SourceRunResult[] = [];
  for (const source of rows) {
    if (!source.adapterKey) continue;
    if (!options.sourceId && !sourceInScope(scope, source)) continue;
    results.push(await runSource(source, options));
  }
  return results;
}
