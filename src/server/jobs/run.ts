import { and, eq, lt } from "drizzle-orm";

import { getDb } from "../db";
import { notifyPlaceFeedBroke } from "../places/health";
import { jobs, scrapeRuns, sources, type JobCountry, type Source } from "../db/schema";
import { getSetting } from "../settings";
import { placeJobCountries } from "../places/store";
import { getJobBoardAdapter } from "./registry";
import { loadMatchConfig, scoreJob } from "./match";
import {
  cleanText,
  fingerprintJob,
  inferContractType,
  inferSeniority,
  parseSalary,
} from "./normalise";
import type { ScrapedJob } from "../scrapers/types";

export type JobRunResult = {
  sourceId: string;
  name: string;
  status: "ok" | "error" | "skipped" | "not_modified";
  found: number;
  created: number;
  updated: number;
  duplicates: number;
  /** Fetched but not stored: a general board's advert matched no category. */
  filtered?: number;
  durationMs: number;
  error?: string;
};

/** Countries the user asked for, plus remote if enabled. */
export function wantedCountries(): Set<string> {
  const locations = getSetting("jobs.locations", "IE,GB,DE,GE")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const wanted = new Set<string>(locations);
  // A place with a jobs link is a place the person wants jobs from.
  for (const code of placeJobCountries()) wanted.add(code);
  if (getSetting("jobs.include_remote", "true") !== "false") wanted.add("REMOTE");
  return wanted;
}

/** Normalises a parsed posting and drops anything outside the chosen countries. */
function prepare(job: ScrapedJob, wanted: Set<string>): ScrapedJob | null {
  const title = cleanText(job.title);
  if (!title || !job.url) return null;

  const country = (job.country ?? "OTHER") as JobCountry;
  if (!wanted.has(country) && !(job.remote && wanted.has("REMOTE"))) return null;

  const salary = job.salaryText ? parseSalary(job.salaryText, job.currency ?? "EUR") : null;

  return {
    ...job,
    title,
    country,
    employer: job.employer ? cleanText(job.employer) : undefined,
    description: job.description ? cleanText(job.description).slice(0, 6000) : undefined,
    salaryMin: job.salaryMin ?? salary?.min,
    salaryMax: job.salaryMax ?? salary?.max,
    currency: job.currency ?? salary?.currency ?? "EUR",
    contractType: job.contractType ?? inferContractType(`${title} ${job.description ?? ""}`),
    seniority: job.seniority ?? inferSeniority(title),
  };
}

/**
 * Fetches one board and reconciles its postings.
 *
 * Same rules as the funding pipeline: unchanged pages cost a 304, adverts that
 * vanish are archived rather than deleted, and a role carried by two boards is
 * stored once with the second source recorded.
 */
export async function runJobBoard(
  source: Source,
  options: { force?: boolean } = {},
): Promise<JobRunResult> {
  const startedAt = new Date();
  const startedMs = Date.now();
  const db = getDb();
  const adapter = getJobBoardAdapter(source.adapterKey);

  if (!adapter) {
    return {
      sourceId: source.id,
      name: source.name,
      status: "skipped",
      found: 0,
      created: 0,
      updated: 0,
      duplicates: 0,
      durationMs: 0,
    };
  }

  const config = { ...(adapter.defaultConfig ?? {}), ...(source.configJson ?? {}) };

  try {
    const conditional = options.force
      ? {}
      : { etag: source.etag, lastModified: source.lastModified };
    const first = await adapter.fetch(conditional, config);

    if (first.notModified && !options.force) {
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
        duplicates: 0,
        durationMs: Date.now() - startedMs,
      };
    }

    const bodies = [first.body];
    const pages = adapter.pages ?? 1;
    for (let page = 2; page <= pages; page += 1) {
      if (!adapter.fetchPage) break;
      try {
        const next = await adapter.fetchPage({}, page);
        if (!next.notModified) bodies.push(next.body);
      } catch {
        break; // a missing page must not fail the whole board
      }
    }

    const wanted = wantedCountries();
    const parsed: ScrapedJob[] = [];
    for (const body of bodies) {
      for (const raw of adapter.parse(body, { url: source.listUrl ?? source.url, config })) {
        const job = prepare(raw, wanted);
        if (job) parsed.push(job);
      }
    }

    // Extra safety: a board returning the same page twice must not double-count.
    const unique = [...new Map(parsed.map((job) => [job.url, job])).values()];

    const now = new Date();
    let created = 0;
    let updated = 0;
    let duplicates = 0;
    let filtered = 0;

    db.transaction((tx) => {
      const matchConfig = loadMatchConfig();
      const boardFocus = adapter.focus ?? "general";

      for (const job of unique) {
        const fingerprint = fingerprintJob(job.employer, job.title, job.country, job.city);
        const match = scoreJob(
          {
            title: job.title,
            description: job.description,
            country: job.country,
            remote: job.remote,
            postedAt: job.postedAt,
            boardFocus,
          },
          matchConfig,
          now,
        );

        // A general board carries every sector. An advert that matches no enabled
        // category is not stored at all — the list is curated, not a dump of SAP
        // roles. It still counts as fetched, and any earlier copy falls out of the
        // "unseen → archive" rule below.
        if (boardFocus === "general" && match.score === 0) {
          filtered += 1;
          continue;
        }

        const existing = tx
          .select()
          .from(jobs)
          .where(and(eq(jobs.sourceId, source.id), eq(jobs.url, job.url)))
          .get();

        if (existing) {
          tx.update(jobs)
            .set({
              title: job.title,
              employer: job.employer ?? existing.employer,
              country: job.country,
              region: job.region ?? existing.region,
              city: job.city ?? existing.city,
              remote: job.remote ?? existing.remote,
              salaryText: job.salaryText ?? existing.salaryText,
              salaryMin: job.salaryMin ?? existing.salaryMin,
              salaryMax: job.salaryMax ?? existing.salaryMax,
              currency: job.currency ?? existing.currency,
              contractType: job.contractType ?? existing.contractType,
              seniority: job.seniority ?? existing.seniority,
              postedAt: job.postedAt ?? existing.postedAt,
              expiresAt: job.expiresAt ?? existing.expiresAt,
              descriptionMd: job.description ?? existing.descriptionMd,
              fingerprint,
              boardFocus,
              matchScore: match.score,
              matchReasons: match.reasons,
              categoryKey: match.categoryKey,
              lastSeenAt: now,
              updatedAt: now,
            })
            .where(eq(jobs.id, existing.id))
            .run();
          updated += 1;
          continue;
        }

        // Same role already stored from another board?
        const twin = tx
          .select({
            id: jobs.id,
            alsoSeenOn: jobs.alsoSeenOn,
          })
          .from(jobs)
          .where(eq(jobs.fingerprint, fingerprint))
          .get();

        if (twin) {
          const merged = [...(twin.alsoSeenOn ?? []), { sourceId: source.id, url: job.url }].filter(
            (entry, index, all) => all.findIndex((other) => other.url === entry.url) === index,
          );
          tx.update(jobs).set({ alsoSeenOn: merged, lastSeenAt: now }).where(eq(jobs.id, twin.id)).run();
          duplicates += 1;
          continue;
        }

        tx.insert(jobs)
          .values({
            id: crypto.randomUUID(),
            sourceId: source.id,
            externalId: job.externalId ?? null,
            fingerprint,
            title: job.title,
            employer: job.employer ?? null,
            url: job.url,
            country: job.country,
            region: job.region ?? null,
            city: job.city ?? null,
            remote: job.remote ?? false,
            salaryText: job.salaryText ?? null,
            salaryMin: job.salaryMin ?? null,
            salaryMax: job.salaryMax ?? null,
            currency: job.currency ?? "EUR",
            contractType: job.contractType ?? "unknown",
            seniority: job.seniority ?? "unknown",
            postedAt: job.postedAt ?? null,
            expiresAt: job.expiresAt ?? null,
            descriptionMd: job.description ?? null,
            boardFocus,
            matchScore: match.score,
            matchReasons: match.reasons,
            categoryKey: match.categoryKey,
            firstSeenAt: now,
            lastSeenAt: now,
          })
          .run();
        created += 1;
      }

      // Anything unseen this run has been taken down — archive, never delete.
      tx.update(jobs)
        .set({ archived: true, updatedAt: now })
        .where(
          and(eq(jobs.sourceId, source.id), eq(jobs.archived, false), lt(jobs.lastSeenAt, startedAt)),
        )
        .run();
    });

    db.update(sources)
      .set({
        lastCheckedAt: now,
        lastStatus: "ok",
        lastError: null,
        etag: first.etag ?? source.etag,
        lastModified: first.lastModified ?? source.lastModified,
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
      sourceId: source.id,
      name: source.name,
      status: "ok",
      found: unique.length,
      created,
      updated,
      duplicates,
      filtered,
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
      sourceId: source.id,
      name: source.name,
      status: "error",
      found: 0,
      created: 0,
      updated: 0,
      duplicates: 0,
      durationMs: Date.now() - startedMs,
      error: message,
    };
  }
}

/** Runs every enabled job board, one at a time (politeness, not just simplicity). */
export async function refreshAllJobBoards(
  options: { force?: boolean; sourceId?: string } = {},
): Promise<JobRunResult[]> {
  const db = getDb();
  const rows = options.sourceId
    ? db.select().from(sources).where(eq(sources.id, options.sourceId)).all()
    : db
        .select()
        .from(sources)
        .where(and(eq(sources.kind, "job_board"), eq(sources.enabled, true)))
        .all();

  // The scheduled check reads only what can produce a listed job: a board in a
  // chosen country (or a place the person added), with at least one category on.
  const wanted = wantedCountries();
  const anyCategory = loadMatchConfig().entries.length > 0;

  const results: JobRunResult[] = [];
  for (const source of rows) {
    if (!source.adapterKey) continue;
    if (!options.sourceId) {
      if (!anyCategory) continue;
      if (!source.configJson?.place && !wanted.has(source.country ?? "IE")) continue;
    }
    results.push(await runJobBoard(source, options));
  }
  return results;
}
