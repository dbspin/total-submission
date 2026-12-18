import { and, asc, inArray } from "drizzle-orm";

import { notSample } from "@/server/sample/sample-data";
import { getDb } from "../db";
import {
  DISCIPLINES,
  SUBMISSION_KINDS,
  SUBMISSION_STATUSES,
  projectSubmissions,
  projects,
  type Discipline,
  type SubmissionKind,
  type SubmissionStatus,
} from "../db/schema";
import {
  PROJECT_FORMATS,
  PROJECT_FORMAT_GROUPS,
  PROJECT_FORMAT_LABELS,
  PROJECT_STAGES,
  type ProjectFormatValue,
  type ProjectStageValue,
} from "../projects/constants";
import { addSubmission, createProject } from "../projects/service";

/**
 * A share file: projects (and, if wanted, their submission history) written
 * as plain JSON that another person's copy of the app can import.
 *
 * Only what describes the work travels. Nothing tied to this machine does:
 * no database ids, no attached files, no applications, no settings. Importing
 * never overwrites: a project the recipient already has (same title and same
 * format) gains only the submissions it lacks.
 */

export const SHARE_KIND = "total-submission-share";
export const SHARE_VERSION = 1;
/** Projects brought in from someone else's file carry this tag, so they are easy to find. */
export const SHARED_TAG = "shared";

export type ShareSubmission = {
  outlet: string;
  kind: string;
  status: string;
  submitted_at: string | null;
  responded_at: string | null;
  fee_cents: number | null;
  url: string | null;
  response?: string | null;
  notes?: string | null;
};

export type ShareProject = {
  title: string;
  format: string;
  stage: string;
  status: string;
  disciplines: string[];
  tags: string[];
  logline: string | null;
  synopsis: string | null;
  target_date: string | null;
  budget_target: number | null;
  currency: string;
  submissions?: ShareSubmission[];
};

export type ShareFile = {
  kind: typeof SHARE_KIND;
  version: number;
  app: "Total Submission";
  exported_at: string;
  /** The formats chosen at export, or "all". */
  formats: string[] | "all";
  includes: { submissions: boolean; notes: boolean };
  projects: ShareProject[];
};

export type ShareOptions = {
  /** Which formats to include; "all" (or an empty list) means everything. */
  formats: ProjectFormatValue[] | "all";
  /** Include each project's submission history (where it went, when, outcome). */
  submissions: boolean;
  /** Include private notes and outlets' responses on those submissions. */
  notes: boolean;
};

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);

/** The projects (and submissions) to share, ready to be written as JSON. */
export function buildShareFile(options: ShareOptions, exportedAt = new Date()): ShareFile {
  const db = getDb();
  const everything = options.formats === "all" || options.formats.length === 0;
  const chosen = everything ? [...PROJECT_FORMATS] : (options.formats as ProjectFormatValue[]);

  const rows = db
    .select()
    .from(projects)
    .where(and(inArray(projects.format, chosen), notSample(projects.id)))
    .orderBy(asc(projects.title))
    .all();

  const byProject = new Map<string, ShareSubmission[]>();
  if (options.submissions && rows.length > 0) {
    const subs = db
      .select()
      .from(projectSubmissions)
      .where(
        inArray(
          projectSubmissions.projectId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(asc(projectSubmissions.submittedAt))
      .all();
    for (const sub of subs) {
      const entry: ShareSubmission = {
        outlet: sub.outlet,
        kind: sub.kind,
        status: sub.status,
        submitted_at: iso(sub.submittedAt),
        responded_at: iso(sub.respondedAt),
        fee_cents: sub.feeCents ?? null,
        url: sub.url ?? null,
      };
      if (options.notes) {
        entry.response = sub.response ?? null;
        entry.notes = sub.notes ?? null;
      }
      const list = byProject.get(sub.projectId) ?? [];
      list.push(entry);
      byProject.set(sub.projectId, list);
    }
  }

  return {
    kind: SHARE_KIND,
    version: SHARE_VERSION,
    app: "Total Submission",
    exported_at: exportedAt.toISOString(),
    formats: everything ? "all" : chosen,
    includes: { submissions: options.submissions, notes: options.submissions && options.notes },
    projects: rows.map((row) => {
      const project: ShareProject = {
        title: row.title,
        format: row.format,
        stage: row.stage,
        status: row.status,
        disciplines: row.disciplines ?? [],
        tags: (row.tags ?? []).filter((tag) => tag !== SHARED_TAG),
        logline: row.logline ?? null,
        synopsis: row.synopsisMd ?? null,
        target_date: iso(row.targetDate),
        budget_target: row.budgetTarget ?? null,
        currency: row.currency,
      };
      if (options.submissions) project.submissions = byProject.get(row.id) ?? [];
      return project;
    }),
  };
}

/** "Total Submission – Films – 2026-12-17.json", named after what is inside. */
export function shareFileName(file: Pick<ShareFile, "formats" | "exported_at">): string {
  const day = file.exported_at.slice(0, 10);
  let what: string;
  if (file.formats === "all") {
    what = "Everything";
  } else {
    const chosen = new Set(file.formats);
    const whole = PROJECT_FORMAT_GROUPS.filter((group) => group.formats.every((format) => chosen.has(format)));
    const covered = new Set(whole.flatMap((group) => group.formats));
    const loose = file.formats.filter((format) => !covered.has(format as ProjectFormatValue));
    const parts = [
      ...whole.map((group) => group.label),
      ...loose.map((format) => PROJECT_FORMAT_LABELS[format as ProjectFormatValue] ?? format),
    ];
    what = parts.length > 3 ? `${parts.length} formats` : parts.join(", ");
  }
  return `Total Submission - ${what} - ${day}.json`.replace(/[/\\:*?"<>|]/g, "-");
}

/** True for anything that looks like a share file, before it is checked in detail. */
export function isShareFile(data: unknown): data is ShareFile {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { kind?: unknown }).kind === SHARE_KIND &&
    Array.isArray((data as { projects?: unknown }).projects)
  );
}

export type ShareImportReport = {
  projectsCreated: string[];
  projectsMatched: string[];
  submissionsAdded: number;
  submissionsSkipped: number;
  errors: string[];
};

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  // A bare day ("2025-03-14") is read as midday, so time zones cannot move it.
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);

/** Brings someone's share file into this copy of the app. Safe to run twice. */
export function importShareFile(data: unknown, options: { dry?: boolean } = {}): ShareImportReport {
  const report: ShareImportReport = {
    projectsCreated: [],
    projectsMatched: [],
    submissionsAdded: 0,
    submissionsSkipped: 0,
    errors: [],
  };
  if (!isShareFile(data)) {
    report.errors.push("This isn't a Total Submission share file.");
    return report;
  }
  if (typeof data.version === "number" && data.version > SHARE_VERSION) {
    report.errors.push("This file was made by a newer version of the app. Update, then import it again.");
    return report;
  }

  const db = getDb();
  const existing = new Map(
    db
      .select({ id: projects.id, title: projects.title, format: projects.format })
      .from(projects)
      .all()
      .map((row) => [`${normalize(row.title)}|${row.format}`, row]),
  );
  const seen = new Set(
    db
      .select({
        projectId: projectSubmissions.projectId,
        outlet: projectSubmissions.outlet,
        status: projectSubmissions.status,
        submittedAt: projectSubmissions.submittedAt,
      })
      .from(projectSubmissions)
      .all()
      .map((row) => submissionKey(row.projectId, row.outlet, row.status, row.submittedAt)),
  );

  for (const raw of data.projects) {
    const entry = (raw ?? {}) as Partial<ShareProject>;
    const title = str(entry.title);
    if (!title) {
      report.errors.push("a project without a title");
      continue;
    }
    const format = entry.format as ProjectFormatValue;
    if (!(PROJECT_FORMATS as readonly string[]).includes(format)) {
      report.errors.push(`${title}: unknown format "${String(entry.format)}"`);
      continue;
    }

    const key = `${normalize(title)}|${format}`;
    let projectId = existing.get(key)?.id ?? null;
    if (projectId) {
      report.projectsMatched.push(title);
    } else {
      const stage = (PROJECT_STAGES as readonly string[]).includes(entry.stage ?? "")
        ? (entry.stage as ProjectStageValue)
        : "idea";
      const status = (["active", "paused", "archived"] as const).find((value) => value === entry.status) ?? "active";
      const disciplines = (Array.isArray(entry.disciplines) ? entry.disciplines : []).filter(
        (value): value is Discipline => (DISCIPLINES as readonly string[]).includes(value),
      );
      const tags = (Array.isArray(entry.tags) ? entry.tags : [])
        .filter((tag): tag is string => typeof tag === "string" && tag.trim() !== "")
        .map((tag) => tag.trim());
      if (!tags.includes(SHARED_TAG)) tags.push(SHARED_TAG);

      projectId = options.dry
        ? `dry:${key}`
        : createProject({
            title,
            format,
            stage,
            status,
            disciplines,
            tags,
            logline: str(entry.logline) ?? undefined,
            synopsisMd: str(entry.synopsis) ?? undefined,
            targetDate: parseDate(entry.target_date),
            budgetTarget: num(entry.budget_target),
            currency: /^[A-Z]{3}$/.test(entry.currency ?? "") ? entry.currency : "EUR",
          });
      existing.set(key, { id: projectId, title, format });
      report.projectsCreated.push(title);
    }

    for (const rawSub of Array.isArray(entry.submissions) ? entry.submissions : []) {
      const sub = (rawSub ?? {}) as Partial<ShareSubmission>;
      const outlet = str(sub.outlet);
      if (!outlet) continue;
      const kind = (SUBMISSION_KINDS as readonly string[]).includes(sub.kind ?? "")
        ? (sub.kind as SubmissionKind)
        : "other";
      const status = (SUBMISSION_STATUSES as readonly string[]).includes(sub.status ?? "")
        ? (sub.status as SubmissionStatus)
        : "sent";
      const submittedAt = parseDate(sub.submitted_at);
      const subKey = submissionKey(projectId, outlet, status, submittedAt);
      if (seen.has(subKey)) {
        report.submissionsSkipped++;
        continue;
      }
      seen.add(subKey);
      if (!options.dry) {
        addSubmission({
          projectId,
          outlet,
          kind,
          status,
          submittedAt,
          respondedAt: parseDate(sub.responded_at),
          feeCents: num(sub.fee_cents),
          url: str(sub.url),
          response: str(sub.response),
          notes: str(sub.notes),
        });
      }
      report.submissionsAdded++;
    }
  }

  return report;
}

function submissionKey(projectId: string, outlet: string, status: string, submittedAt: Date | null): string {
  return [projectId, normalize(outlet), status, submittedAt ? submittedAt.toISOString().slice(0, 10) : ""].join("|");
}

/** One sentence for the screen. */
export function describeShareImport(report: ShareImportReport): string {
  const parts: string[] = [];
  const created = report.projectsCreated.length;
  const matched = report.projectsMatched.length;
  if (created) parts.push(`${created} new project${created === 1 ? "" : "s"} added (tagged "${SHARED_TAG}")`);
  if (matched) parts.push(`${matched} already here`);
  if (report.submissionsAdded) {
    parts.push(`${report.submissionsAdded} submission${report.submissionsAdded === 1 ? "" : "s"} added`);
  }
  if (report.submissionsSkipped) {
    parts.push(`${report.submissionsSkipped} submission${report.submissionsSkipped === 1 ? "" : "s"} already recorded`);
  }
  if (report.errors.length) {
    parts.push(
      created || matched
        ? `${report.errors.length} entr${report.errors.length === 1 ? "y" : "ies"} not understood`
        : report.errors[0],
    );
  }
  return parts.length ? `${parts.join(", ")}.` : "The file had nothing to import.";
}
