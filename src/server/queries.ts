import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  ne,
  not,
  notInArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";

import { getDb } from "./db";
import {
  applicationRequirements,
  applications,
  events,
  jobs,
  notifications,
  opportunities,
  projects,
  researchNotes,
  scrapeRuns,
  sources,
  submissionSnapshots,
  type Application,
  type EventCity,
  type EventKind,
  type EventRow,
  type Job,
  type JobCountry,
  type Opportunity,
  type OpportunityKind,
  type Requirement,
  type ResearchNote,
  type Source,
  type SourceKind,
} from "./db/schema";
import {
  opportunityInScope,
  profileScope,
  scopeIsNarrowed,
  sourceInScope,
  type Scope,
} from "./profile";
import { searchAll } from "./search";

/** Unread bell count. Never throws — the shell must render even if the DB is unhappy. */
export function unreadNotificationCount(): number {
  try {
    const row = getDb()
      .select({ value: count() })
      .from(notifications)
      .where(isNull(notifications.readAt))
      .get();
    return row?.value ?? 0;
  } catch (error) {
    console.error("[queries] unreadNotificationCount failed", error);
    return 0;
  }
}

export type SourceFilters = {
  q?: string;
  kind?: SourceKind | "all";
  enabledOnly?: boolean;
};

export function listSources(filters: SourceFilters = {}, scope: Scope = profileScope()): Source[] {
  const db = getDb();
  // Job boards live in their own tab; Research stays about funding and outlets.
  const clauses = [ne(sources.kind, "job_board"), ne(sources.kind, "event_listing")];

  if (filters.q && filters.q.trim().length > 0) {
    const needle = `%${filters.q.trim()}%`;
    const match = or(
      like(sources.name, needle),
      like(sources.description, needle),
      like(sources.disciplines, needle),
    );
    if (match) clauses.push(match);
  }
  if (filters.kind && filters.kind !== "all") {
    clauses.push(eq(sources.kind, filters.kind));
  }
  if (filters.enabledOnly) {
    clauses.push(eq(sources.enabled, true));
  }

  const query = db.select().from(sources);
  const filtered = clauses.length > 0 ? query.where(and(...clauses)) : query;
  return filtered
    .orderBy(sql`case ${sources.kind}
      when 'funder' then 0
      when 'publisher' then 1
      when 'residency' then 2
      when 'festival' then 3
      when 'market' then 4
      else 5 end`, sources.name)
    .all()
    .filter((source) => sourceInScope(scope, source));
}

export function sourceCounts(scope: Scope = profileScope()): Array<{ kind: SourceKind; total: number; enabled: number }> {
  const counts = new Map<SourceKind, { kind: SourceKind; total: number; enabled: number }>();
  for (const source of listSources({}, scope)) {
    const row = counts.get(source.kind) ?? { kind: source.kind, total: 0, enabled: 0 };
    row.total += 1;
    if (source.enabled) row.enabled += 1;
    counts.set(source.kind, row);
  }
  return [...counts.values()];
}

/** Each source's art forms and country, to test calls against the profile. */
function sourceScopeLookup(): Map<
  string,
  { disciplines: string[]; country: string; configJson: Record<string, string> }
> {
  const rows = getDb()
    .select({
      id: sources.id,
      disciplines: sources.disciplines,
      country: sources.country,
      configJson: sources.configJson,
    })
    .from(sources)
    .all();
  return new Map(rows.map((row) => [row.id, row]));
}

/** Drops calls outside the profile's art forms and countries. */
export function scopeOpportunities<T extends { disciplines: readonly string[]; sourceId: string | null }>(
  rows: T[],
  scope: Scope = profileScope(),
): T[] {
  if (!scopeIsNarrowed(scope)) return rows;
  const lookup = sourceScopeLookup();
  return rows.filter((row) =>
    opportunityInScope(scope, row, row.sourceId ? lookup.get(row.sourceId) : null),
  );
}

export type DeadlineBuckets = {
  thisWeek: number;
  thisMonth: number;
  soonest: { id: string; title: string; closesAt: Date | null } | null;
};

export type OpportunityWithSource = Opportunity & {
  sourceName: string | null;
  sourceUrl: string | null;
};

const opportunitySelection = {
  opportunity: opportunities,
  sourceName: sources.name,
  sourceUrl: sources.url,
};

function shape(rows: Array<{ opportunity: Opportunity; sourceName: string | null; sourceUrl: string | null }>) {
  return rows.map((row) => ({ ...row.opportunity, sourceName: row.sourceName, sourceUrl: row.sourceUrl }));
}

export function getOpportunity(id: string): OpportunityWithSource | null {
  const row = getDb()
    .select(opportunitySelection)
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(eq(opportunities.id, id))
    .get();
  return row ? shape([row])[0] : null;
}

/** Full-text search across stored opportunities, keeping FTS rank order. */
export function countBinnedOpportunities(): number {
  const row = getDb()
    .select({ value: sql<number>`count(*)` })
    .from(opportunities)
    .where(eq(opportunities.archived, true))
    .get();
  return row?.value ?? 0;
}

export function binOpportunity(id: string): void {
  getDb()
    .update(opportunities)
    .set({ archived: true, updatedAt: new Date() })
    .where(eq(opportunities.id, id))
    .run();
}

export function unbinOpportunity(id: string): void {
  getDb()
    .update(opportunities)
    .set({ archived: false, updatedAt: new Date() })
    .where(eq(opportunities.id, id))
    .run();
}

export function searchOpportunities(query: string): OpportunityWithSource[] {
  const hits = searchAll(query, { kinds: ["opportunity"], limit: 60 });
  if (hits.length === 0) return [];

  const ids = hits.map((hit) => hit.refId);
  const rows = getDb()
    .select(opportunitySelection)
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(inArray(opportunities.id, ids))
    .all();

  const byId = new Map(shape(rows).map((row) => [row.id, row]));
  return ids.map((id) => byId.get(id)).filter((row): row is OpportunityWithSource => !!row);
}

/** Application statuses that mean the call has gone out. */
const SENT_STATUSES = sql`('submitted','under_review','awarded','rejected')`;

export function listOpportunities(options: {
  withDeadlinesOnly?: boolean;
  status?: "open" | "all";
  limit?: number;
  /** Show only binned items instead of hiding them. */
  binnedOnly?: boolean;
  /** Only this kind, e.g. "training" for courses and mentorships. */
  kind?: OpportunityKind;
  /** Leave out rows whose call has closed. */
  hideClosed?: boolean;
  /** "only": calls already closed or past their deadline; "hide": everything still live. */
  past?: "only" | "hide";
  /** "only": calls you have already sent an application to; "hide": leave those out. */
  submitted?: "only" | "hide";
  /** Art forms and countries to keep; defaults to the person's profile. */
  scope?: Scope;
} = {}): OpportunityWithSource[] {
  const clauses = [eq(opportunities.archived, options.binnedOnly === true)];
  if (options.withDeadlinesOnly) clauses.push(isNotNull(opportunities.closesAt));
  if ((options.status ?? "all") === "open") clauses.push(eq(opportunities.status, "open"));
  if (options.kind) clauses.push(eq(opportunities.kind, options.kind));
  if (options.hideClosed) clauses.push(ne(opportunities.status, "closed"));
  const isPast = or(eq(opportunities.status, "closed"), lt(opportunities.closesAt, new Date()));
  if (options.past === "only" && isPast) clauses.push(isPast);
  if (options.past === "hide" && isPast) clauses.push(not(isPast));
  if (options.submitted) {
    const sent = sql`exists (select 1 from applications a where a.opportunity_id = ${opportunities.id} and a.status in ${SENT_STATUSES})`;
    clauses.push(options.submitted === "only" ? sent : not(sent));
  }

  const rows = getDb()
    .select(opportunitySelection)
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(and(...clauses))
    .orderBy(
      ...(options.past === "only"
        ? [sql`${opportunities.closesAt} is null`, desc(opportunities.closesAt)]
        : [sql`${opportunities.closesAt} is null`, opportunities.closesAt]),
      opportunities.title,
    )
    .all();

  return scopeOpportunities(shape(rows), options.scope).slice(0, options.limit ?? 200);
}

/**
 * Calls the feeds in My places found, newest first. Feeds carry no closing
 * dates, so these never reach the dated views; this is where they show.
 */
export function listPlaceOpportunities(placeId: string | null, limit = 12): OpportunityWithSource[] {
  const clauses = [
    eq(opportunities.archived, false),
    ne(opportunities.status, "closed"),
    like(opportunities.sourceId, "place:%"),
  ];
  if (placeId) clauses.push(like(opportunities.sourceId, `place:${placeId}:%`));
  const rows = getDb()
    .select(opportunitySelection)
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(and(...clauses))
    .orderBy(desc(opportunities.firstSeenAt))
    .limit(limit)
    .all();
  return shape(rows);
}

/** Rising deadlines for the radar — soonest first. Calls with a submitted application are left out. */
export function upcomingDeadlines(limit = 8, now = new Date(), scope: Scope = profileScope()): OpportunityWithSource[] {
  const rows = getDb()
    .select(opportunitySelection)
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(
      and(
        isNotNull(opportunities.closesAt),
        gte(opportunities.closesAt, now),
        eq(opportunities.status, "open"),
        eq(opportunities.archived, false),
        // Already sent in: nothing left to be reminded of.
        sql`not exists (select 1 from applications a where a.opportunity_id = ${opportunities.id} and a.status in ${SENT_STATUSES})`,
      ),
    )
    .orderBy(opportunities.closesAt)
    .all();

  return scopeOpportunities(shape(rows), scope).slice(0, limit);
}

export function notesForOpportunity(opportunityId: string): ResearchNote[] {
  return getDb()
    .select()
    .from(researchNotes)
    .where(eq(researchNotes.opportunityId, opportunityId))
    .orderBy(desc(researchNotes.createdAt))
    .all();
}

/** Notes attached to a project, pinned first: the festival plan verdict lives here. */
export function notesForProject(projectId: string): ResearchNote[] {
  return getDb()
    .select()
    .from(researchNotes)
    .where(eq(researchNotes.projectId, projectId))
    .orderBy(desc(researchNotes.pinned), desc(researchNotes.updatedAt))
    .all();
}

export type RecentNote = ResearchNote & {
  opportunityTitle: string | null;
  jobTitle: string | null;
  projectTitle: string | null;
  /** Where clicking the note goes: the item it belongs to, scrolled to the note. Null if it belongs to nothing. */
  href: string | null;
  /** What that item is, for the label under the note's title. */
  belongsTo: string | null;
};

export function recentNotes(limit = 5): RecentNote[] {
  const rows = getDb()
    .select({
      note: researchNotes,
      opportunityTitle: opportunities.title,
      jobTitle: jobs.title,
      projectTitle: projects.title,
    })
    .from(researchNotes)
    .leftJoin(opportunities, eq(researchNotes.opportunityId, opportunities.id))
    .leftJoin(jobs, eq(researchNotes.jobId, jobs.id))
    .leftJoin(projects, eq(researchNotes.projectId, projects.id))
    .orderBy(desc(researchNotes.createdAt))
    .limit(limit)
    .all();

  return rows.map((row) => {
    const { note } = row;
    const anchor = `#note-${note.id}`;
    // A note whose item was deleted keeps a dangling id; only link when the join found the item.
    const target = row.opportunityTitle
      ? { href: `/research/opportunities/${note.opportunityId}${anchor}`, belongsTo: row.opportunityTitle }
      : row.jobTitle
        ? { href: `/jobs/${note.jobId}${anchor}`, belongsTo: `Job · ${row.jobTitle}` }
        : row.projectTitle
          ? { href: `/projects/${note.projectId}${anchor}`, belongsTo: `Project · ${row.projectTitle}` }
          : { href: null, belongsTo: null };
    return {
      ...note,
      opportunityTitle: row.opportunityTitle,
      jobTitle: row.jobTitle,
      projectTitle: row.projectTitle,
      ...target,
    };
  });
}

export type JobBoardHealth = {
  id: string;
  name: string;
  adapterKey: string | null;
  lastCheckedAt: Date | null;
  lastStatus: string | null;
  lastError: string | null;
  postings: number;
  lastRunFound: number | null;
};

export function jobBoardHealth(): JobBoardHealth[] {
  const db = getDb();
  return db
    .select({ source: sources })
    .from(sources)
    .where(eq(sources.kind, "job_board"))
    .all()
    .map(({ source }) => {
      const postings = db
        .select({ value: sql<number>`count(*)` })
        .from(jobs)
        .where(and(eq(jobs.sourceId, source.id), eq(jobs.archived, false)))
        .get();

      const lastRun = db
        .select({ found: scrapeRuns.found })
        .from(scrapeRuns)
        .where(and(eq(scrapeRuns.sourceId, source.id), eq(scrapeRuns.status, "ok")))
        .orderBy(sql`${scrapeRuns.startedAt} desc`)
        .get();

      return {
        id: source.id,
        name: source.name,
        adapterKey: source.adapterKey,
        lastCheckedAt: source.lastCheckedAt,
        lastStatus: source.lastStatus,
        lastError: source.lastError,
        postings: postings?.value ?? 0,
        lastRunFound: lastRun?.found ?? null,
      };
    });
}

export type JobStats = {
  total: number;
  matched: number;
  fresh: number;
  starred: number;
  byCountry: Array<{ country: string; total: number }>;
};

export function jobStats(minScore: number): JobStats {
  const db = getDb();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);

  const total = db
    .select({ value: sql<number>`count(*)` })
    .from(jobs)
    .where(eq(jobs.archived, false))
    .get();
  const matched = db
    .select({ value: sql<number>`count(*)` })
    .from(jobs)
    .where(and(eq(jobs.archived, false), gte(jobs.matchScore, minScore)))
    .get();
  const fresh = db
    .select({ value: sql<number>`count(*)` })
    .from(jobs)
    .where(and(eq(jobs.archived, false), gte(jobs.firstSeenAt, weekAgo)))
    .get();
  const starred = db
    .select({ value: sql<number>`count(*)` })
    .from(jobs)
    .where(and(eq(jobs.archived, false), eq(jobs.starred, true)))
    .get();

  const byCountry = db
    .select({ country: jobs.country, total: sql<number>`count(*)` })
    .from(jobs)
    .where(eq(jobs.archived, false))
    .groupBy(jobs.country)
    .orderBy(sql`count(*) desc`)
    .all();

  return {
    total: total?.value ?? 0,
    matched: matched?.value ?? 0,
    fresh: fresh?.value ?? 0,
    starred: starred?.value ?? 0,
    byCountry,
  };
}

export type SourceHealth = {
  id: string;
  name: string;
  adapterKey: string | null;
  enabled: boolean;
  lastCheckedAt: Date | null;
  lastStatus: "ok" | "error" | "never" | null;
  lastError: string | null;
  opportunities: number;
};

export function sourceHealth(): SourceHealth[] {
  const db = getDb();
  const rows = db
    .select({
      source: sources,
      opportunities: sql<number>`(select count(*) from ${opportunities} where ${opportunities.sourceId} = sources.id)`,
    })
    .from(sources)
    .where(isNotNull(sources.adapterKey))
    .all();

  return rows.map(({ source, opportunities: total }) => ({
    id: source.id,
    name: source.name,
    adapterKey: source.adapterKey,
    enabled: source.enabled,
    lastCheckedAt: source.lastCheckedAt,
    lastStatus: source.lastStatus,
    lastError: source.lastError,
    opportunities: total,
  }));
}
export function deadlineBuckets(): DeadlineBuckets {
  try {
    const db = getDb();
    const now = Date.now();
    const week = now + 7 * 86_400_000;
    const month = now + 30 * 86_400_000;

    const rows = db
      .select({ id: opportunities.id, title: opportunities.title, closesAt: opportunities.closesAt })
      .from(opportunities)
      .where(and(eq(opportunities.archived, false), sql`${opportunities.closesAt} >= ${now}`))
      .orderBy(opportunities.closesAt)
      .all();

    return {
      thisWeek: rows.filter((r) => (r.closesAt?.getTime() ?? Infinity) <= week).length,
      thisMonth: rows.filter((r) => (r.closesAt?.getTime() ?? Infinity) <= month).length,
      soonest: rows[0] ?? null,
    };
  } catch {
    return { thisWeek: 0, thisMonth: 0, soonest: null };
  }
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export type ProjectOverviewRow = {
  id: string;
  title: string;
  format: string;
  stage: string;
  applications: number;
  submitted: number;
  submissions: number;
  links: number;
  updatedAt: Date;
};

/** One row per project with submission counts, for the overview table. */
export function projectOverview(): ProjectOverviewRow[] {
  // Correlated subqueries must name the outer table explicitly. `${projects.id}`
  // renders as a bare `"id"`, which SQLite resolves against the *inner* table and
  // silently returns 0 — that is why these columns were all zeros.
  return getDb()
    .select({
      id: projects.id,
      title: projects.title,
      format: projects.format,
      stage: projects.stage,
      updatedAt: projects.updatedAt,
      applications: sql<number>`(select count(*) from applications a where a.project_id = projects.id)`,
      submitted: sql<number>`(select count(*) from applications a where a.project_id = projects.id and a.submitted_at is not null)`,
      submissions: sql<number>`(select count(*) from project_submissions s where s.project_id = projects.id)`,
      links: sql<number>`(select count(*) from project_links l where l.project_id = projects.id)`,
    })
    .from(projects)
    // Work already published sinks to the bottom; what is still in play stays on top.
    .orderBy(
      sql`(${projects.stage} = 'published')`,
      sql`(select count(*) from applications a where a.project_id = projects.id) desc`,
      desc(projects.updatedAt),
    )
    .all();
}

export type ProjectMark = { files: number; awaiting: number };

/**
 * Per project: files attached to it, and sends still waiting for a reply. A send
 * is a recorded submission or a submitted application, counted the same way as
 * "awaiting" on the project's own page.
 */
export function projectMarks(): Map<string, ProjectMark> {
  const rows = getDb()
    .select({
      id: projects.id,
      files: sql<number>`(select count(*) from files f where f.owner_type = 'project' and f.owner_id = projects.id)`,
      awaiting: sql<number>`(select count(*) from project_submissions s where s.project_id = projects.id and s.status in ('sent','no_response'))
        + (select count(*) from applications a where a.project_id = projects.id and a.status in ('submitted','under_review'))`,
    })
    .from(projects)
    .all();
  return new Map(rows.map(({ id, ...mark }) => [id, mark]));
}

/* ------------------------------------------------------------------ */
/* Applications                                                        */
/* ------------------------------------------------------------------ */

export type ApplicationRow = Application & {
  requirementCount: number;
  doneCount: number;
  /** Documents or signatures still outstanding — the things that sink applications. */
  missingDocs: number;
};

const applicationCounts = {
  requirementCount: sql<number>`(select count(*) from application_requirements r where r.application_id = applications.id)`,
  doneCount: sql<number>`(select count(*) from application_requirements r where r.application_id = applications.id and r.status = 'done')`,
  missingDocs: sql<number>`(select count(*) from application_requirements r where r.application_id = applications.id and r.kind in ('document','signature') and r.status not in ('done','not_applicable'))`,
};

export function listApplications(): ApplicationRow[] {
  return getDb()
    .select({ application: applications, ...applicationCounts })
    .from(applications)
    .orderBy(desc(applications.updatedAt))
    .all()
    .map((row) => ({ ...row.application, ...row }));
}

export function applicationStatusCounts(): Record<string, number> {
  const rows = getDb()
    .select({ status: applications.status, total: sql<number>`count(*)` })
    .from(applications)
    .groupBy(applications.status)
    .all();
  return Object.fromEntries(rows.map((row) => [row.status, row.total]));
}

export function applicationForJob(jobId: string): { id: string; status: string } | null {
  const row = getDb()
    .select({ id: applications.id, status: applications.status })
    .from(applications)
    .where(eq(applications.jobId, jobId))
    .get();
  return row ?? null;
}

export function applicationForOpportunity(
  opportunityId: string,
): { id: string; status: string } | null {
  const row = getDb()
    .select({ id: applications.id, status: applications.status })
    .from(applications)
    .where(eq(applications.opportunityId, opportunityId))
    .get();
  return row ?? null;
}

export type ApplicationAnalytics = {
  total: number;
  decided: number;
  awarded: number;
  successRate: number | null;
  requestedTotal: number;
  awardedTotal: number;
  byOrganisation: Array<{ organisation: string; applied: number; won: number; awarded: number }>;
};

/** Outcome analytics: the honest scoreboard, funding and jobs together. */
export function applicationAnalytics(): ApplicationAnalytics {
  const rows = listApplications();
  const decided = rows.filter((row) => row.status === "awarded" || row.status === "rejected");
  const awarded = rows.filter((row) => row.status === "awarded");

  const requestedTotal = rows.reduce((sum, row) => sum + (row.amountRequested ?? 0), 0);
  const awardedTotal = awarded.reduce((sum, row) => sum + (row.amountAwarded ?? 0), 0);

  const byOrganisation = new Map<string, { applied: number; won: number; awarded: number }>();
  for (const application of rows) {
    const key = application.organisation ?? "Unknown";
    const entry = byOrganisation.get(key) ?? { applied: 0, won: 0, awarded: 0 };
    entry.applied += 1;
    if (application.status === "awarded") {
      entry.won += 1;
      entry.awarded += application.amountAwarded ?? 0;
    }
    byOrganisation.set(key, entry);
  }

  return {
    total: rows.length,
    decided: decided.length,
    awarded: awarded.length,
    successRate: decided.length === 0 ? null : awarded.length / decided.length,
    requestedTotal,
    awardedTotal,
    byOrganisation: [...byOrganisation.entries()]
      .map(([organisation, stats]) => ({ organisation, ...stats }))
      .sort((a, b) => b.applied - a.applied)
      .slice(0, 6),
  };
}

export function applicationsForProject(projectId: string): ApplicationRow[] {
  return getDb()
    .select({ application: applications, ...applicationCounts })
    .from(applications)
    .where(eq(applications.projectId, projectId))
    .orderBy(desc(applications.updatedAt))
    .all()
    .map((row) => ({ ...row.application, ...row }));
}

export type ApplicationDetail = {
  application: Application;
  requirements: Requirement[];
  snapshots: Array<{ id: string; takenAt: Date; packSha256: string; notes: string | null }>;
  job: { id: string; title: string; employer: string | null; url: string } | null;
  opportunity: { id: string; title: string; url: string | null } | null;
};

export function getApplication(id: string): ApplicationDetail | null {
  const db = getDb();
  const application = db.select().from(applications).where(eq(applications.id, id)).get();
  if (!application) return null;

  const requirements = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, id))
    .orderBy(sql`${applicationRequirements.position} asc`)
    .all();

  const snapshots = db
    .select({
      id: submissionSnapshots.id,
      takenAt: submissionSnapshots.takenAt,
      packSha256: submissionSnapshots.packSha256,
      notes: submissionSnapshots.notes,
    })
    .from(submissionSnapshots)
    .where(eq(submissionSnapshots.applicationId, id))
    .orderBy(desc(submissionSnapshots.takenAt))
    .all();

  const job = application.jobId
    ? (db
        .select({ id: jobs.id, title: jobs.title, employer: jobs.employer, url: jobs.url })
        .from(jobs)
        .where(eq(jobs.id, application.jobId))
        .get() ?? null)
    : null;

  const opportunity = application.opportunityId
    ? (db
        .select({ id: opportunities.id, title: opportunities.title, url: opportunities.url })
        .from(opportunities)
        .where(eq(opportunities.id, application.opportunityId))
        .get() ?? null)
    : null;

  return { application, requirements, snapshots, job, opportunity };
}

export type JobWithSource = Job & { sourceName: string | null };

export type JobFilters = {
  country?: string;
  /** Free-text city, matched case-insensitively: "Dublin" finds "Dublin 2". */
  city?: string;
  category?: string;
  /** Kept for callers that only want matches; the list now gates on score by default. */
  matchedOnly?: boolean;
  /** Below this score a posting is hidden unless `allScores` is set. */
  minScore?: number;
  allScores?: boolean;
  starredOnly?: boolean;
  includeArchived?: boolean;
  limit?: number;
};

function shapeJobs(rows: Array<{ job: Job; sourceName: string | null }>): JobWithSource[] {
  return rows.map((row) => ({ ...row.job, sourceName: row.sourceName }));
}

export function listJobs(filters: JobFilters = {}): JobWithSource[] {
  const clauses: SQL[] = [];

  if (!filters.includeArchived) clauses.push(eq(jobs.archived, false));
  if (filters.country && filters.country !== "all") {
    clauses.push(eq(jobs.country, filters.country as JobCountry));
  }
  if (filters.city && filters.city.trim().length > 0) {
    // City text is whatever the board published ("Dublin 2", "Berlin, Germany"),
    // so a contains match is the honest comparison.
    clauses.push(like(sql`lower(${jobs.city})`, `%${filters.city.trim().toLowerCase()}%`));
  }
  if (filters.category && filters.category !== "all") {
    clauses.push(eq(jobs.categoryKey, filters.category));
  }
  if (filters.starredOnly) clauses.push(eq(jobs.starred, true));
  // Categories decide what is listed. Below-threshold rows only appear when the
  // reader explicitly asks for everything — they are stored either way.
  if (!filters.allScores && filters.minScore !== undefined) {
    clauses.push(gte(jobs.matchScore, filters.minScore));
  }

  const rows = getDb()
    .select({ job: jobs, sourceName: sources.name })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(clauses.length > 0 ? and(...clauses) : undefined)
    .orderBy(desc(jobs.matchScore), sql`${jobs.postedAt} is null`, desc(jobs.postedAt))
    .limit(filters.limit ?? 200)
    .all();

  return shapeJobs(rows);
}

/** Full-text search over stored postings, keeping FTS rank order. */
export function searchJobs(term: string): JobWithSource[] {
  const hits = searchAll(term, { kinds: ["job"], limit: 200 });
  if (hits.length === 0) return [];

  const ids = hits.map((hit) => hit.refId);
  const rows = getDb()
    .select({ job: jobs, sourceName: sources.name })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(inArray(jobs.id, ids))
    .all();

  const byId = new Map(rows.map((row) => [row.job.id, row]));
  return ids
    .map((id) => byId.get(id))
    .filter((row): row is (typeof rows)[number] => !!row)
    .map((row) => ({ ...row.job, sourceName: row.sourceName }));
}

export function getJob(id: string): JobWithSource | null {
  const row = getDb()
    .select({ job: jobs, sourceName: sources.name })
    .from(jobs)
    .leftJoin(sources, eq(jobs.sourceId, sources.id))
    .where(eq(jobs.id, id))
    .get();
  return row ? { ...row.job, sourceName: row.sourceName } : null;
}

export function notesForJob(jobId: string): ResearchNote[] {
  return getDb()
    .select()
    .from(researchNotes)
    .where(eq(researchNotes.jobId, jobId))
    .orderBy(desc(researchNotes.createdAt))
    .all();
}

export function jobCountryFacets(filters: { category?: string; minScore?: number } = {}): Array<{
  country: string;
  total: number;
}> {
  const clauses = [eq(jobs.archived, false)];
  if (filters.category && filters.category !== "all") {
    clauses.push(eq(jobs.categoryKey, filters.category));
  }
  if (filters.minScore !== undefined) clauses.push(gte(jobs.matchScore, filters.minScore));

  return getDb()
    .select({ country: jobs.country, total: sql<number>`count(*)` })
    .from(jobs)
    .where(and(...clauses))
    .groupBy(jobs.country)
    .orderBy(sql`count(*) desc`)
    .all();
}

/**
 * How many postings a place chip would show. Counts use the same score gate as
 * the list, so a chip never promises rows the list then hides.
 */
export function jobCityCounts(
  cities: string[],
  minScore: number,
): Array<{ city: string; total: number }> {
  const db = getDb();
  return cities.map((city) => {
    const row = db
      .select({ value: sql<number>`count(*)` })
      .from(jobs)
      .where(
        and(
          eq(jobs.archived, false),
          gte(jobs.matchScore, minScore),
          like(sql`lower(${jobs.city})`, `%${city.toLowerCase()}%`),
        ),
      )
      .get();
    return { city, total: row?.value ?? 0 };
  });
}

export function jobCategoryFacets(): Array<{ category: string; total: number }> {
  const rows = getDb()
    .select({ category: jobs.categoryKey, total: sql<number>`count(*)` })
    .from(jobs)
    .where(and(eq(jobs.archived, false), isNotNull(jobs.categoryKey)))
    .groupBy(jobs.categoryKey)
    .orderBy(sql`count(*) desc`)
    .all();

  return rows.map((row) => ({ category: row.category ?? "other", total: row.total }));
}
/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */

export type EventWhen = "today" | "weekend" | "week" | "month" | "all";

export type EventFilters = {
  city?: EventCity | "all";
  when?: EventWhen;
  kind?: EventKind | "all";
  freeOnly?: boolean;
  /** Free, or priced at or below this many euro. */
  cheapUnder?: number;
  starredOnly?: boolean;
  /** Show the events dismissed on this computer instead of the rest. */
  dismissedOnly?: boolean;
  /** Kinds never shown (Settings → Events). */
  hiddenKinds?: string[];
  /** Only events scoring at least this; undefined shows everything. */
  minScore?: number;
};

export type EventListRow = EventRow & { sourceName: string | null };

const EVENT_DAY = 86_400_000;

/**
 * The window for a "when" chip, as [from, to). Computed in Dublin time, which
 * is one hour from Berlin: close enough for "this weekend" in either city.
 */
/** The listing URL saved for an event row (used by the in-app preview). */
export function getEventUrl(id: string): string | null {
  return getDb().select({ url: events.url }).from(events).where(eq(events.id, id)).get()?.url ?? null;
}

/** One stored event with its listing's name, for the in-app detail page. */
export function getEvent(id: string): EventListRow | null {
  const row = getDb()
    .select({ event: events, sourceName: sources.name })
    .from(events)
    .leftJoin(sources, eq(events.sourceId, sources.id))
    .where(eq(events.id, id))
    .get();
  return row ? { ...row.event, sourceName: row.sourceName } : null;
}

export function eventWindow(when: EventWhen, now = new Date()): { from: Date; to: Date | null } {
  const zone = "Europe/Dublin";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(get("year"));
  const month = Number(get("month")) - 1;
  const day = Number(get("day"));
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday"));
  const midnight = (offsetDays: number) => {
    const naive = Date.UTC(year, month, day + offsetDays);
    // Dublin is UTC+0 or +1: correct by its offset at that instant.
    const offset = new Date(naive).toLocaleString("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" });
    return new Date(naive - Number(offset.slice(0, 2)) * 3_600_000);
  };

  switch (when) {
    case "today":
      return { from: now, to: midnight(1) };
    case "weekend": {
      // Friday evening to Sunday night; on a weekend day, from now.
      const toMonday = 7 - weekday;
      if (weekday >= 5) return { from: now, to: midnight(toMonday) };
      const friday = new Date(midnight(4 - weekday).getTime() + 17 * 3_600_000);
      return { from: now > friday ? now : friday, to: midnight(toMonday) };
    }
    case "week":
      return { from: now, to: midnight(8) };
    case "month":
      return { from: now, to: midnight(31) };
    default:
      return { from: now, to: null };
  }
}

export function listEvents(filters: EventFilters = {}, now = new Date()): EventListRow[] {
  const db = getDb();
  const { from, to } = eventWindow(filters.when ?? "month", now);
  const clauses: SQL[] = [eq(events.archived, false), eq(events.dismissed, !!filters.dismissedOnly)];

  if (filters.city && filters.city !== "all") clauses.push(eq(events.city, filters.city));
  if (filters.kind && filters.kind !== "all") clauses.push(eq(events.kind, filters.kind));
  if (filters.freeOnly) clauses.push(eq(events.free, true));
  if (filters.cheapUnder !== undefined) {
    clauses.push(sql`(${events.free} = 1 or ${events.priceMin} <= ${filters.cheapUnder})`);
  }
  if (filters.starredOnly) clauses.push(eq(events.starred, true));
  if (filters.hiddenKinds && filters.hiddenKinds.length > 0 && !filters.starredOnly) {
    clauses.push(notInArray(events.kind, filters.hiddenKinds as EventKind[]));
  }
  // A starred event always shows, whatever its score.
  if (filters.minScore !== undefined) {
    clauses.push(sql`(${events.score} >= ${filters.minScore} or ${events.starred} = 1)`);
  }

  // Overlaps the window: hasn't finished before it starts, starts before it ends.
  // Undated rows only show under "all".
  const lastMoment = sql`coalesce(${events.endsAt}, ${events.startsAt} + ${EVENT_DAY})`;
  if (filters.when === "all") {
    clauses.push(sql`(${events.startsAt} is null or ${lastMoment} >= ${from.getTime()})`);
  } else {
    clauses.push(isNotNull(events.startsAt));
    clauses.push(sql`${lastMoment} >= ${from.getTime()}`);
    if (to) clauses.push(sql`${events.startsAt} < ${to.getTime()}`);
  }

  return db
    .select({ event: events, sourceName: sources.name })
    .from(events)
    .leftJoin(sources, eq(events.sourceId, sources.id))
    .where(and(...clauses))
    .orderBy(sql`${events.startsAt} is null`, events.startsAt, events.title)
    .limit(600)
    .all()
    .map(({ event, sourceName }) => ({ ...event, sourceName }));
}

/** How many upcoming events are dismissed on this computer, for the "Dismissed" chip. */
export function dismissedEventCount(now = new Date()): number {
  return (
    getDb()
      .select({ total: count() })
      .from(events)
      .where(
        and(
          eq(events.archived, false),
          eq(events.dismissed, true),
          sql`(${events.startsAt} is null or coalesce(${events.endsAt}, ${events.startsAt} + ${EVENT_DAY}) >= ${now.getTime()})`,
        ),
      )
      .get()?.total ?? 0
  );
}

export function eventCityCounts(
  now = new Date(),
  filters: { hiddenKinds?: string[]; minScore?: number } = {},
): Record<string, number> {
  const rows = getDb()
    .select({ city: events.city, total: count() })
    .from(events)
    .where(
      and(
        eq(events.archived, false),
        eq(events.dismissed, false),
        filters.hiddenKinds && filters.hiddenKinds.length > 0
          ? notInArray(events.kind, filters.hiddenKinds as EventKind[])
          : undefined,
        filters.minScore !== undefined
          ? sql`(${events.score} >= ${filters.minScore} or ${events.starred} = 1)`
          : undefined,
        sql`(${events.startsAt} is null or coalesce(${events.endsAt}, ${events.startsAt} + ${EVENT_DAY}) >= ${now.getTime()})`,
      ),
    )
    .groupBy(events.city)
    .all();
  return Object.fromEntries(rows.map((row) => [row.city, row.total]));
}

export type EventListingHealth = {
  id: string;
  name: string;
  url: string;
  city: EventCity;
  enabled: boolean;
  lastCheckedAt: Date | null;
  lastStatus: string | null;
  lastError: string | null;
  events: number;
};

export function eventListingHealth(): EventListingHealth[] {
  const db = getDb();
  return db
    .select()
    .from(sources)
    .where(eq(sources.kind, "event_listing"))
    .orderBy(sources.country, sources.name)
    .all()
    // A link with no feed is a link to open, not a listing the app reads.
    .filter((source) => !!source.adapterKey)
    .map((source) => ({
      id: source.id,
      name: source.name,
      url: source.url,
      city: (source.configJson?.city || (source.country === "DE" ? "berlin" : "dublin")) as EventCity,
      enabled: source.enabled,
      lastCheckedAt: source.lastCheckedAt,
      lastStatus: source.lastStatus,
      lastError: source.lastError,
      events:
        db
          .select({ value: count() })
          .from(events)
          .where(and(eq(events.sourceId, source.id), eq(events.archived, false)))
          .get()?.value ?? 0,
    }));
}
