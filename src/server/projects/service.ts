import { createHash } from "node:crypto";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "../db";
import { filesDir } from "../db/paths";
import {
  applications,
  files,
  opportunities,
  projectLinks,
  projects,
  projectSubmissions,
  researchNotes,
} from "../db/schema";
import { getSetting, setSetting } from "../settings";
import type {
  Discipline,
  ProjectFormat,
  ProjectStage,
  SubmissionKind,
  SubmissionStatus,
} from "../db/schema";

export type ProjectInput = {
  title: string;
  format: ProjectFormat;
  disciplines?: Discipline[];
  logline?: string;
  synopsisMd?: string;
  stage?: ProjectStage;
  status?: "active" | "paused" | "archived";
  tags?: string[];
  castCrew?: Array<{ role: string; name: string }>;
  budgetTarget?: number | null;
  currency?: string;
  targetDate?: Date | null;
};

/* ------------------------------------------------------------------ */
/* Deleted projects                                                    */
/* ------------------------------------------------------------------ */

const DELETED_TITLES_KEY = "deleted_project_titles";
const looseTitle = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function deletedTitles(): string[] {
  try {
    const parsed: unknown = JSON.parse(getSetting(DELETED_TITLES_KEY, "[]"));
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/**
 * True when a project with this title was deleted on purpose. Imports skip such
 * titles, so re-importing a Submittable or FilmFreeway export does not bring
 * a deleted project back.
 */
export function isDeletedProjectTitle(title: string): boolean {
  const key = looseTitle(title);
  return key !== "" && deletedTitles().includes(key);
}

function forgetDeletedTitle(title: string): void {
  const key = looseTitle(title);
  const list = deletedTitles();
  if (list.includes(key)) setSetting(DELETED_TITLES_KEY, JSON.stringify(list.filter((item) => item !== key)));
}

export type ProjectDeletionImpact = {
  submissions: number;
  files: number;
  links: number;
  applications: number;
  notes: number;
};

/** What deleting a project removes (submissions, files, links) and what it keeps (applications, notes). */
export function projectDeletionImpact(id: string): ProjectDeletionImpact {
  const db = getDb();
  const n = sql<number>`count(*)`;
  const one = (query: { get(): { n: number } | undefined }) => query.get()?.n ?? 0;
  return {
    submissions: one(db.select({ n }).from(projectSubmissions).where(eq(projectSubmissions.projectId, id))),
    files: one(db.select({ n }).from(files).where(and(eq(files.ownerType, "project"), eq(files.ownerId, id)))),
    links: one(db.select({ n }).from(projectLinks).where(eq(projectLinks.projectId, id))),
    applications: one(db.select({ n }).from(applications).where(eq(applications.projectId, id))),
    notes: one(db.select({ n }).from(researchNotes).where(eq(researchNotes.projectId, id))),
  };
}

/**
 * Deletes a project with its submissions, scheme links and files. Applications
 * and research notes are kept and just lose their link to it. The title is
 * remembered so imports do not recreate the project.
 */
export function deleteProject(id: string): boolean {
  const project = getProject(id);
  if (!project) return false;
  const db = getDb();

  for (const file of listFiles("project", id)) deleteFile(file.id);
  db.update(researchNotes).set({ projectId: null }).where(eq(researchNotes.projectId, id)).run();
  db.update(applications).set({ projectId: null }).where(eq(applications.projectId, id)).run();
  db.delete(projects).where(eq(projects.id, id)).run(); // submissions and links cascade

  const key = looseTitle(project.title);
  const list = deletedTitles();
  if (key && !list.includes(key)) setSetting(DELETED_TITLES_KEY, JSON.stringify([...list, key]));
  return true;
}

export function createProject(input: ProjectInput): string {
  forgetDeletedTitle(input.title);
  const id = crypto.randomUUID();
  const now = new Date();

  getDb()
    .insert(projects)
    .values({
      id,
      title: input.title,
      format: input.format,
      disciplines: input.disciplines ?? [],
      logline: input.logline ?? null,
      synopsisMd: input.synopsisMd ?? null,
      stage: input.stage ?? "idea",
      status: input.status ?? "active",
      tags: input.tags ?? [],
      budgetTarget: input.budgetTarget ?? null,
      currency: input.currency ?? "EUR",
      targetDate: input.targetDate ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return id;
}

export function updateProject(id: string, input: Partial<ProjectInput> & { status?: "active" | "paused" | "archived" }): void {
  getDb()
    .update(projects)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(projects.id, id))
    .run();
}

export function listProjects() {
  return getDb().select().from(projects).orderBy(desc(projects.updatedAt)).all();
}

/** The columns a project card or row needs; skips the synopsis, credits and tags, which can be large. */
export function listProjectCards() {
  return getDb()
    .select({
      id: projects.id,
      title: projects.title,
      format: projects.format,
      stage: projects.stage,
      status: projects.status,
      logline: projects.logline,
      budgetTarget: projects.budgetTarget,
    })
    .from(projects)
    .orderBy(desc(projects.updatedAt))
    .all();
}

export function getProject(id: string) {
  return getDb().select().from(projects).where(eq(projects.id, id)).get() ?? null;
}

/** Rough discipline profile of a project, derived from its format. */
const FORMAT_DISCIPLINES: Record<ProjectFormat, string[]> = {
  feature: ["film"],
  short: ["film"],
  documentary: ["documentary", "film"],
  tv_drama: ["tv"],
  tv_unscripted: ["tv"],
  animation: ["animation"],
  tv_series: ["tv"],
  web_series: ["tv"],
  comedy: ["film", "tv"],
  novel: ["literature", "fiction"],
  short_stories: ["literature", "fiction"],
  poetry_collection: ["poetry", "literature"],
  nonfiction_book: ["nonfiction", "literature"],
  play: ["theatre"],
  screenplay: ["film"],
  radio: ["radio", "literature"],
  poem: ["poetry", "literature"],
  experimental: ["film"],
  painting: ["visual"],
  drawing_print: ["visual"],
  sculpture: ["visual"],
  photography: ["visual"],
  installation: ["visual"],
  moving_image: ["visual", "film"],
  mixed_media: ["visual"],
  other: [],
};

export type OpportunitySuggestion = {
  opportunityId: string;
  title: string;
  sourceName: string | null;
  closesAt: Date | null;
  score: number;
  reasons: string[];
};

/**
 * Rules-based project ↔ scheme matching.
 *
 * Deterministic and local: it only suggests, and the reason is always shown, so
 * an odd suggestion is easy to dismiss rather than mysterious.
 */
export function suggestOpportunitiesForProject(
  projectId: string,
  limit = 5,
): OpportunitySuggestion[] {
  const db = getDb();
  const project = getProject(projectId);
  if (!project) return [];

  const wanted = new Set([
    ...FORMAT_DISCIPLINES[project.format],
    ...project.disciplines,
  ]);

  const rows = db
    .select({
      opportunity: opportunities,
      sourceName: sql<string | null>`(select name from sources s where s.id = ${opportunities.sourceId})`,
    })
    .from(opportunities)
    .where(eq(opportunities.archived, false))
    .all();

  const alreadyLinked = new Set(
    db
      .select({ opportunityId: projectLinks.opportunityId })
      .from(projectLinks)
      .where(eq(projectLinks.projectId, projectId))
      .all()
      .map((row) => row.opportunityId),
  );

  const now = new Date();
  const suggestions: OpportunitySuggestion[] = [];

  for (const { opportunity, sourceName } of rows) {
    if (alreadyLinked.has(opportunity.id)) continue;

    const shared = opportunity.disciplines.filter((discipline) => wanted.has(discipline));
    let score = 0;
    const reasons: string[] = [];

    if (shared.length > 0) {
      score += shared.length * 3;
      reasons.push(`Shares ${shared.join(", ")}`);
    }
    if (opportunity.status === "open") {
      score += 2;
      reasons.push("Open now");
    }
    if (opportunity.closesAt) {
      const days = Math.round((opportunity.closesAt.getTime() - now.getTime()) / 86_400_000);
      if (days >= 0 && days <= 90) {
        score += 2;
        reasons.push(`Closes in ${days} days`);
      }
    }
    if (score === 0) continue;

    suggestions.push({
      opportunityId: opportunity.id,
      title: opportunity.title,
      sourceName,
      closesAt: opportunity.closesAt,
      score,
      reasons,
    });
  }

  return suggestions.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function linkProjectToOpportunity(projectId: string, opportunityId: string, score?: number): void {
  getDb()
    .insert(projectLinks)
    .values({
      id: crypto.randomUUID(),
      projectId,
      opportunityId,
      fitScore: score ?? null,
      rationale: null,
    })
    .onConflictDoNothing()
    .run();
}

export function unlinkProjectFromOpportunity(projectId: string, opportunityId: string): void {
  getDb()
    .delete(projectLinks)
    .where(
      and(eq(projectLinks.projectId, projectId), eq(projectLinks.opportunityId, opportunityId)),
    )
    .run();
}

export function linkedOpportunities(projectId: string) {
  return getDb()
    .select({
      linkId: projectLinks.id,
      fitScore: projectLinks.fitScore,
      rationale: projectLinks.rationale,
      opportunityId: opportunities.id,
      title: opportunities.title,
      status: opportunities.status,
      closesAt: opportunities.closesAt,
    })
    .from(projectLinks)
    .innerJoin(opportunities, eq(projectLinks.opportunityId, opportunities.id))
    .where(eq(projectLinks.projectId, projectId))
    .all();
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

function sanitiseName(name: string): string {
  return name
    .replace(/[^\w.\-() ]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

/**
 * Stores an uploaded file on disk and records it.
 *
 * Same title for the same owner bumps the version rather than overwriting, so
 * "Treatment v1, v2, v3" is visible and the old bytes stay on disk. The sha256
 * is what proves a submission pack later.
 */
export function saveFile(
  ownerType: FileOwnerType,
  ownerId: string,
  file: File,
  kind: FileKind = "other",
): Promise<string> {
  return (async () => {
    const bytes = Buffer.from(await file.arrayBuffer());
    return saveBytes(ownerType, ownerId, file.name, file.type || "application/octet-stream", bytes, kind);
  })();
}

/** "bank" is the answer bank's document shelf: CVs and the like, kept once and re-used. */
export type FileOwnerType = "project" | "application" | "opportunity" | "note" | "bank";
export type FileKind =
  | "script"
  | "treatment"
  | "budget"
  | "letter"
  | "proof"
  | "image"
  | "link"
  | "cv"
  | "other";

/** Every answer bank document has this owner, so sync can carry them without a parent row. */
export const BANK_OWNER_ID = "library";

/** Shared by uploads and by tests that don't have a File object. */
export function saveBytes(
  ownerType: FileOwnerType,
  ownerId: string,
  name: string,
  mime: string,
  bytes: Buffer,
  kind: FileKind = "other",
): string {
  const db = getDb();
  const title = name.trim() || "untitled";
  const safe = sanitiseName(title);
  const id = crypto.randomUUID();
  const storagePath = path.join(filesDir(), `${id}-${safe}`);

  writeFileSync(storagePath, bytes);

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const previous = db
    .select({ version: files.version })
    .from(files)
    .where(
      and(
        eq(files.ownerType, ownerType),
        eq(files.ownerId, ownerId),
        eq(files.title, title),
      ),
    )
    .orderBy(sql`${files.version} desc`)
    .get();

  db.insert(files)
    .values({
      id,
      ownerType,
      ownerId,
      kind,
      title,
      mime,
      sizeBytes: bytes.byteLength,
      sha256,
      storagePath,
      version: (previous?.version ?? 0) + 1,
    })
    .run();

  return id;
}

export function listFiles(ownerType: FileOwnerType, ownerId: string) {
  return getDb()
    .select()
    .from(files)
    .where(and(eq(files.ownerType, ownerType), eq(files.ownerId, ownerId)))
    .orderBy(desc(files.createdAt))
    .all();
}

export function getFile(id: string) {
  return getDb().select().from(files).where(eq(files.id, id)).get() ?? null;
}

export function readFileBytes(id: string): Buffer | null {
  const record = getFile(id);
  if (!record?.storagePath) return null;
  try {
    return readFileSync(record.storagePath);
  } catch {
    return null;
  }
}

/**
 * Puts a copy of a stored file under another owner (bank to application, or back).
 * The bytes are copied, so deleting one copy never breaks the other. Returns null if the
 * source is missing from disk.
 */
export function copyFileTo(fileId: string, ownerType: FileOwnerType, ownerId: string): string | null {
  const record = getFile(fileId);
  const bytes = record ? readFileBytes(fileId) : null;
  if (!record || !bytes) return null;
  return saveBytes(
    ownerType,
    ownerId,
    record.title,
    record.mime ?? "application/octet-stream",
    bytes,
    record.kind as FileKind,
  );
}

/** Removes the record and the bytes. Versions are not chained, so this is final. */
export function deleteFile(id: string): void {
  const record = getFile(id);
  if (!record) return;

  getDb().delete(files).where(eq(files.id, id)).run();
  if (record.storagePath) {
    try {
      unlinkSync(record.storagePath);
    } catch {
      // Already gone; the record is what matters.
    }
  }
}

/* ------------------------------------------------------------------ */
/* Writing submissions                                                 */
/* ------------------------------------------------------------------ */

export type SubmissionInput = {
  projectId: string;
  outlet: string;
  kind?: SubmissionKind;
  status?: SubmissionStatus;
  submittedAt?: Date | null;
  respondedAt?: Date | null;
  feeCents?: number | null;
  response?: string | null;
  url?: string | null;
  notes?: string | null;
};

/**
 * Records one send. Deliberately allows duplicates: the same story to the same
 * magazine in two different windows is a real thing, and only the writer knows.
 */
export function addSubmission(input: SubmissionInput): string {
  const id = crypto.randomUUID();
  const now = new Date();

  getDb()
    .insert(projectSubmissions)
    .values({
      id,
      projectId: input.projectId,
      outlet: input.outlet.trim(),
      kind: input.kind ?? "publication",
      status: input.status ?? "sent",
      submittedAt: input.submittedAt ?? null,
      respondedAt: input.respondedAt ?? null,
      feeCents: input.feeCents ?? null,
      response: input.response?.trim() || null,
      url: input.url?.trim() || null,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return id;
}

export type SubmissionPatch = Partial<Omit<SubmissionInput, "projectId">>;

/** Changes the fields given; anything left out stays as it was. null clears a date, fee or text. */
export function updateSubmission(id: string, patch: SubmissionPatch): void {
  const set: Partial<typeof projectSubmissions.$inferInsert> = { updatedAt: new Date() };
  if (patch.outlet !== undefined && patch.outlet.trim()) set.outlet = patch.outlet.trim();
  if (patch.kind !== undefined) set.kind = patch.kind;
  if (patch.status !== undefined) set.status = patch.status;
  if (patch.submittedAt !== undefined) set.submittedAt = patch.submittedAt;
  if (patch.respondedAt !== undefined) set.respondedAt = patch.respondedAt;
  if (patch.feeCents !== undefined) set.feeCents = patch.feeCents;
  if (patch.response !== undefined) set.response = patch.response?.trim() || null;
  if (patch.url !== undefined) set.url = patch.url?.trim() || null;
  getDb().update(projectSubmissions).set(set).where(eq(projectSubmissions.id, id)).run();
}

export function deleteSubmission(id: string): void {
  getDb().delete(projectSubmissions).where(eq(projectSubmissions.id, id)).run();
}

/** Newest first; undated rows sink to the bottom rather than pretending to be new. */
export function submissionsForProject(projectId: string) {
  return getDb()
    .select()
    .from(projectSubmissions)
    .where(eq(projectSubmissions.projectId, projectId))
    .orderBy(
      sql`${projectSubmissions.submittedAt} is null`,
      desc(projectSubmissions.submittedAt),
      desc(projectSubmissions.createdAt),
    )
    .all();
}

/** The newest send for each of several projects, in one query. */
export function latestSubmissionsFor(projectIds: string[]) {
  const out = new Map<string, { outlet: string; submittedAt: Date | null }>();
  if (projectIds.length === 0) return out;
  const rows = getDb()
    .select({
      projectId: projectSubmissions.projectId,
      outlet: projectSubmissions.outlet,
      submittedAt: projectSubmissions.submittedAt,
    })
    .from(projectSubmissions)
    .where(inArray(projectSubmissions.projectId, projectIds))
    .orderBy(
      sql`${projectSubmissions.submittedAt} is null`,
      desc(projectSubmissions.submittedAt),
      desc(projectSubmissions.createdAt),
    )
    .all();
  for (const row of rows) if (!out.has(row.projectId)) out.set(row.projectId, row);
  return out;
}

export function submissionStats(projectId: string): {
  total: number;
  accepted: number;
  rejected: number;
  pending: number;
} {
  const rows = getDb()
    .select({ status: projectSubmissions.status, total: sql<number>`count(*)` })
    .from(projectSubmissions)
    .where(eq(projectSubmissions.projectId, projectId))
    .groupBy(projectSubmissions.status)
    .all();

  const byStatus = new Map(rows.map((row) => [row.status, row.total]));
  const accepted = byStatus.get("accepted") ?? 0;
  const rejected = byStatus.get("rejected") ?? 0;
  const noResponse = byStatus.get("no_response") ?? 0;
  const sent = byStatus.get("sent") ?? 0;

  return {
    total: rows.reduce((sum, row) => sum + row.total, 0),
    accepted,
    rejected,
    pending: sent + noResponse,
  };
}
