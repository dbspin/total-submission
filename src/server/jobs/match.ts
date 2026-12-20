import { eq } from "drizzle-orm";

import { getDb } from "../db";
import { jobs } from "../db/schema";
import { getSetting } from "../settings";
import { placeJobCountries } from "../places/store";
import { countryLabel } from "@/lib/places";
import { buildTermIndex, parseCategories, type JobCategory } from "./categories";

/**
 * Deterministic job matching.
 *
 * No model calls: a posting scores on literal keyword hits, board type, location
 * and recency. Every point carries a reason, so the UI can explain itself.
 *
 * Two principles keep precision usable:
 *  - exclusion terms kill corporate titles that happen to contain "director";
 *   - only categories the person has switched on, in countries they chose, are
 *     listed; curated arts boards get a relevance prior on top of that.
 */

export type MatchInput = {
  title: string;
  description?: string | null;
  country?: string | null;
  remote?: boolean | null;
  postedAt?: Date | null;
  boardFocus?: "arts" | "general" | null;
};

export type MatchResult = {
  score: number;
  reasons: string[];
  categoryKey: string | null;
};

export type MatchConfig = {
  categories: JobCategory[];
  entries: Array<{ term: string; categoryId: string; label: string }>;
  /** Terms of switched-off categories: a title naming one of these roles is hidden. */
  offEntries: Array<{ term: string; categoryId: string; label: string }>;
  locations: Set<string>;
  includeRemote: boolean;
  excludeTerms: string[];
};

const COUNTRY_LABELS: Record<string, string> = {
  IE: "Ireland",
  GB: "UK",
  DE: "Germany",
  GE: "Georgia",
  REMOTE: "Remote",
  OTHER: "unknown location",
};

export function loadMatchConfig(): MatchConfig {
  const categories = parseCategories(getSetting("jobs.categories", ""));
  return {
    categories,
    entries: buildTermIndex(categories),
    offEntries: buildTermIndex(categories, { enabled: false }),
    locations: new Set([
      ...getSetting("jobs.locations", "IE,GB,DE,GE")
        .split(",")
        .map((value) => value.trim().toUpperCase())
        .filter(Boolean),
      ...placeJobCountries(),
    ]),
    includeRemote: getSetting("jobs.include_remote", "true") !== "false",
    excludeTerms: getSetting("jobs.exclude_terms", "")
      .split(/[,\n]/)
      .map((term) => term.trim().toLowerCase())
      .filter((term) => term.length > 2),
  };
}

function daysAgo(value: Date, now: Date): number {
  return Math.floor((now.getTime() - value.getTime()) / 86_400_000);
}

/**
 * Bands:
 *   title keyword hit      +40  (+5 per extra distinct category, cap +10)
 *   description-only hit   +20
 *   arts-sector board      +25  (only on top of a keyword hit)
 *   location               +20  (remote +15 instead)
 *   posted within 7 days   +10
 *
 * A posting that fits no switched-on category, names a switched-off role in its
 * title, or is in a country not chosen scores 0.
 */
export function scoreJob(input: MatchInput, config: MatchConfig, now = new Date()): MatchResult {
  const title = input.title.toLowerCase();
  const description = (input.description ?? "").toLowerCase();
  const isArtsBoard = (input.boardFocus ?? "general") === "arts";

  const excluded = config.excludeTerms.find((term) => title.includes(term));
  if (excluded) {
    return { score: 0, reasons: [`Not relevant — title mentions “${excluded}”`], categoryKey: null };
  }

  // Distinct categories matched by the title, longest term (most specific) first.
  const titleCategories: Array<{ categoryId: string; label: string; term: string }> = [];
  for (const entry of config.entries) {
    if (!title.includes(entry.term)) continue;
    if (titleCategories.some((hit) => hit.categoryId === entry.categoryId)) continue;
    titleCategories.push(entry);
  }

  if (titleCategories.length === 0) {
    const off = config.offEntries.find((entry) => title.includes(entry.term));
    if (off) {
      return { score: 0, reasons: [`Switched off — ${off.label}`], categoryKey: null };
    }
  }

  const country = (input.country ?? "OTHER").toUpperCase();
  const inCountry = config.locations.has(country);
  if (!inCountry && !(input.remote && config.includeRemote)) {
    return { score: 0, reasons: ["Outside your job countries"], categoryKey: null };
  }

  let bodyCategory: { categoryId: string; label: string; term: string } | null = null;
  if (titleCategories.length === 0) {
    for (const entry of config.entries) {
      if (description.includes(entry.term)) {
        bodyCategory = entry;
        break;
      }
    }
  }

  const reasons: string[] = [];
  let score = 0;
  let categoryKey: string | null = null;

  if (titleCategories.length > 0) {
    const primary = titleCategories[0];
    categoryKey = primary.categoryId;
    score += 40;
    reasons.push(`Title matches “${primary.term}” — ${primary.label}`);

    const extra = Math.min(titleCategories.length - 1, 2);
    if (extra > 0) {
      score += extra * 5;
      reasons.push(
        `Also matches ${titleCategories
          .slice(1, 1 + extra)
          .map((hit) => `“${hit.term}”`)
          .join(", ")}`,
      );
    }
  } else if (bodyCategory && !isArtsBoard) {
    // A general board's description mentions everything ("our editor", "the
    // production team", "visual editor"), so only a title hit counts as a fit.
    // This is what keeps SAP and platform-engineer ads out of the list.
    return { score: 0, reasons: ["No category keyword in the title"], categoryKey: null };
  } else if (bodyCategory) {
    categoryKey = bodyCategory.categoryId;
    score += 20;
    reasons.push(`Description mentions “${bodyCategory.term}” — ${bodyCategory.label}`);
  } else {
    return { score: 0, reasons: ["Fits none of your job categories"], categoryKey: null };
  }

  if (isArtsBoard) {
    score += 25;
    reasons.push("Arts-sector board");
  }

  if (inCountry) {
    score += 20;
    reasons.push(`Location: ${COUNTRY_LABELS[country] ?? countryLabel(country)}`);
  } else if (input.remote && config.includeRemote) {
    score += 15;
    reasons.push("Remote role");
  }

  if (input.postedAt) {
    const age = daysAgo(input.postedAt, now);
    if (age >= 0 && age <= 7) {
      score += 10;
      reasons.push(age === 0 ? "Posted today" : `Posted ${age} day${age === 1 ? "" : "s"} ago`);
    }
  }

  return { score: Math.max(0, Math.min(100, score)), reasons: reasons.slice(0, 5), categoryKey };
}

/** Cheap scoring used at ingest, so new rows arrive already ranked. */
export function scoreForStorage(input: MatchInput): MatchResult {
  return scoreJob(input, loadMatchConfig());
}

/**
 * Re-scores every stored posting. Called after settings change, so switching a
 * category off takes effect immediately rather than at the next fetch.
 */
export function rescoreAllJobs(): { scored: number; changed: number; matched: number } {
  const db = getDb();
  const config = loadMatchConfig();
  const now = new Date();
  const minScore = Number(getSetting("jobs.min_score", "40")) || 40;

  const rows = db
    .select({
      id: jobs.id,
      title: jobs.title,
      descriptionMd: jobs.descriptionMd,
      country: jobs.country,
      remote: jobs.remote,
      postedAt: jobs.postedAt,
      boardFocus: jobs.boardFocus,
      matchScore: jobs.matchScore,
      categoryKey: jobs.categoryKey,
    })
    .from(jobs)
    .where(eq(jobs.archived, false))
    .all();

  let changed = 0;
  let matched = 0;

  for (const row of rows) {
    const result = scoreJob(
      { ...row, description: row.descriptionMd },
      config,
      now,
    );
    if (result.score >= minScore) matched += 1;
    if (result.score === row.matchScore && result.categoryKey === row.categoryKey) continue;

    db.update(jobs)
      .set({
        matchScore: result.score,
        matchReasons: result.reasons,
        categoryKey: result.categoryKey,
        updatedAt: now,
      })
      .where(eq(jobs.id, row.id))
      .run();
    changed += 1;
  }

  return { scored: rows.length, changed, matched };
}
