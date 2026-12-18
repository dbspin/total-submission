import { readdirSync, readFileSync } from "node:fs";
import { notSample } from "@/server/sample/sample-data";
import path from "node:path";

import { getDb } from "../db";
import { importsDir } from "../db/paths";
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
import { PROJECT_FORMATS, PROJECT_STAGES } from "../projects/constants";
import { addSubmission, createProject, isDeletedProjectTitle } from "../projects/service";
import { importFilmFreewayPage, isFilmFreewayPage } from "./filmfreeway-pages";
import { importFilmFreewayTable, isFilmFreewayTable, readFilmFreewayTable } from "./filmfreeway";
import { importSubmittableCsv, isSubmittableCsv, readSubmittableCsv } from "./submittable";
import { importShareFile, isShareFile } from "../share/share";

/**
 * Imports lists of projects and writing submissions from JSON.
 *
 * The lists are the person's own data, so they live in their documents folder
 * (`importsDir()`), never in the repository. Both imports are repeatable:
 * what is already in the database is skipped, nothing is overwritten.
 */

export type ProjectEntry = {
  title: string;
  format: string;
  stage?: string;
  disciplines?: string[];
  tags?: string[];
  logline?: string;
  synopsis?: string;
};

export type SubmissionEntry = {
  project: string;
  outlet: string;
  kind?: string;
  status?: string;
  submitted_at?: string | null;
  responded_at?: string | null;
  fee_cents?: number | null;
  response?: string | null;
  url?: string | null;
  notes?: string | null;
};

export type ImportReport = {
  created: string[];
  skipped: string[];
  errors: string[];
};

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Titles are compared loosely: a title that is a prefix of an existing one (or
 * vice versa) is skipped, so "Novel (working title)" does not duplicate
 * "Novel" — unless either title marks a medium in parentheses, because
 * "Film (Feature)" and "Film (Short Film)" are two projects.
 */
export function importProjects(entries: ProjectEntry[], options: { dry?: boolean } = {}): ImportReport {
  const report: ImportReport = { created: [], skipped: [], errors: [] };
  const existing = getDb()
    .select({ title: projects.title })
    .from(projects)
    .where(notSample(projects.id))
    .all()
    .map((row) => ({ raw: row.title, norm: normalize(row.title) }));

  for (const entry of entries) {
    const title = (entry.title ?? "").trim();
    if (!title) {
      report.errors.push("entry without a title");
      continue;
    }
    if (isDeletedProjectTitle(title)) {
      report.skipped.push(`${title} — deleted earlier, not brought back`);
      continue;
    }
    if (!/\p{L}/u.test(title)) {
      report.errors.push(`"${title}" is only a number, not a project title: skipped`);
      continue;
    }
    if (!(PROJECT_FORMATS as readonly string[]).includes(entry.format)) {
      report.errors.push(`${title}: unknown format "${entry.format}"`);
      continue;
    }
    const stage = entry.stage ?? "idea";
    if (!(PROJECT_STAGES as readonly string[]).includes(stage)) {
      report.errors.push(`${title}: unknown stage "${stage}"`);
      continue;
    }
    const disciplines = entry.disciplines ?? [];
    const bad = disciplines.filter((value) => !(DISCIPLINES as readonly string[]).includes(value));
    if (bad.length > 0) {
      report.errors.push(`${title}: unknown discipline(s) ${bad.join(", ")}`);
      continue;
    }

    const key = normalize(title);
    const marksMedium = (value: string) => /[()]/.test(value);
    const clash = existing.find(
      (candidate) =>
        candidate.norm === key ||
        (!marksMedium(title) &&
          !marksMedium(candidate.raw) &&
          (candidate.norm.startsWith(`${key} `) || key.startsWith(`${candidate.norm} `))),
    );
    if (clash) {
      report.skipped.push(`${title} — matches existing "${clash.raw}"`);
      continue;
    }

    if (!options.dry) {
      createProject({
        title,
        format: entry.format as (typeof PROJECT_FORMATS)[number],
        stage: stage as (typeof PROJECT_STAGES)[number],
        disciplines: disciplines as Discipline[],
        tags: entry.tags ?? [],
        logline: entry.logline?.trim() || undefined,
        synopsisMd: entry.synopsis?.trim() || undefined,
      });
    }
    existing.push({ raw: title, norm: key });
    report.created.push(title);
  }

  return report;
}

/** An identical (project, outlet, status, date) row is skipped, so re-running is safe. */
export function importSubmissions(
  entries: SubmissionEntry[],
  options: { dry?: boolean } = {},
): ImportReport {
  const report: ImportReport = { created: [], skipped: [], errors: [] };
  const rows = getDb().select({ id: projects.id, title: projects.title }).from(projects).where(notSample(projects.id)).all();
  const byTitle = new Map(rows.map((row) => [normalize(row.title), row]));

  const resolveProject = (title: string) => {
    const key = normalize(title);
    const exact = byTitle.get(key);
    if (exact) return exact;
    for (const [candidate, row] of byTitle) {
      if (candidate.startsWith(`${key} `) || key.startsWith(`${candidate} `)) return row;
    }
    return null;
  };

  const seen = new Set(
    getDb()
      .select({
        projectId: projectSubmissions.projectId,
        outlet: projectSubmissions.outlet,
        status: projectSubmissions.status,
        submittedAt: projectSubmissions.submittedAt,
      })
      .from(projectSubmissions)
      .all()
      .map((row) =>
        [
          row.projectId,
          normalize(row.outlet),
          row.status,
          row.submittedAt ? row.submittedAt.toISOString().slice(0, 10) : "",
        ].join("|"),
      ),
  );

  const orphaned = new Set<string>();
  for (const entry of entries) {
    if (isDeletedProjectTitle(entry.project ?? "")) {
      report.skipped.push(`${entry.project} — project deleted earlier, submission not brought back`);
      continue;
    }
    const project = resolveProject(entry.project ?? "");
    if (!project) {
      orphaned.add(entry.project);
      continue;
    }
    const outlet = (entry.outlet ?? "").trim();
    if (!outlet) continue;

    const kind = entry.kind ?? "publication";
    const status = entry.status ?? "sent";
    if (!(SUBMISSION_KINDS as readonly string[]).includes(kind)) {
      report.errors.push(`${entry.project}: unknown kind "${kind}"`);
      continue;
    }
    if (!(SUBMISSION_STATUSES as readonly string[]).includes(status)) {
      report.errors.push(`${entry.project}: unknown status "${status}"`);
      continue;
    }

    const key = [project.id, normalize(outlet), status, entry.submitted_at ?? ""].join("|");
    if (seen.has(key)) {
      report.skipped.push(`${project.title} → ${outlet} — already recorded`);
      continue;
    }
    seen.add(key);

    if (!options.dry) {
      addSubmission({
        projectId: project.id,
        outlet,
        kind: kind as SubmissionKind,
        status: status as SubmissionStatus,
        submittedAt: entry.submitted_at ? new Date(`${entry.submitted_at}T12:00:00`) : null,
        respondedAt: entry.responded_at ? new Date(`${entry.responded_at}T12:00:00`) : null,
        feeCents: entry.fee_cents ?? null,
        response: entry.response ?? null,
        url: entry.url ?? null,
        notes: entry.notes ?? null,
      });
    }
    report.created.push(`${project.title} → ${outlet} (${status})`);
  }

  for (const title of orphaned) report.skipped.push(`${title} — no project with that title`);
  return report;
}

export type FileReport = ImportReport & {
  file: string;
  kind: "projects" | "submissions" | "submittable" | "filmfreeway" | "filmfreeway-page" | "share" | "unknown";
};

export type ImportKind = FileReport["kind"];

/** What one file holds: a JSON list, a Submittable export, a FilmFreeway sheet, or nothing we read. */
export function classifyImport(name: string, text: string): { kind: ImportKind; count: number; error?: string } {
  if (/\.(xlsx|xls|numbers)$/i.test(name)) {
    return { kind: "unknown", count: 0, error: "a spreadsheet file: save or export it as CSV first" };
  }
  if (/\.html?$/i.test(name)) {
    return isFilmFreewayPage(name, text)
      ? { kind: "filmfreeway-page", count: 1 }
      : { kind: "unknown", count: 0, error: "a web page, but not a saved FilmFreeway project page" };
  }
  if (/\.(csv|tsv|txt)$/i.test(name)) {
    // FilmFreeway first: its sheets name a Festival column, which Submittable's never do.
    if (isFilmFreewayTable(text)) return { kind: "filmfreeway", count: readFilmFreewayTable(text).rows.length };
    if (isSubmittableCsv(text)) return { kind: "submittable", count: readSubmittableCsv(text).rows.length };
    return { kind: "unknown", count: 0 };
  }
  try {
    const data = JSON.parse(text) as { projects?: unknown[]; submissions?: unknown[] };
    if (isShareFile(data)) return { kind: "share", count: data.projects.length };
    if (Array.isArray(data.projects)) return { kind: "projects", count: data.projects.length };
    if (Array.isArray(data.submissions)) return { kind: "submissions", count: data.submissions.length };
    return { kind: "unknown", count: 0 };
  } catch (error) {
    return { kind: "unknown", count: 0, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The JSON lists, Submittable CSV exports and FilmFreeway submission sheets
 * (.csv or .tsv) in the documents folder, read and classified.
 */
export function listImportFiles(dir = importsDir()): Array<{ file: string; kind: ImportKind; count: number; error?: string }> {
  let names: string[] = [];
  try {
    names = readdirSync(dir).filter((name) => /\.(json|csv|tsv|html?)$/i.test(name) && !name.startsWith("."));
  } catch {
    return [];
  }
  return names.sort().map((name) => {
    const file = path.join(dir, name);
    try {
      return { file, ...classifyImport(name, readFileSync(file, "utf8")) };
    } catch (error) {
      return { file, kind: "unknown" as const, count: 0, error: error instanceof Error ? error.message : String(error) };
    }
  });
}

/**
 * Imports files given by name and contents, from the Imports folder or picked
 * in Settings. Projects first, so submissions find them, then Submittable
 * exports and FilmFreeway sheets (which make their own projects). A file that
 * isn't one of these is reported, not guessed at.
 */
export function importTexts(entries: Array<{ file: string; text: string }>, options: { dry?: boolean } = {}): FileReport[] {
  const classified = entries.map((entry) => ({ ...entry, ...classifyImport(entry.file, entry.text) }));
  const reports: FileReport[] = [];
  const order: ImportKind[] = ["projects", "submissions", "submittable", "filmfreeway", "filmfreeway-page"];
  for (const kind of order) {
    for (const entry of classified.filter((candidate) => candidate.kind === kind)) {
      let report: ImportReport;
      if (kind === "projects" || kind === "submissions") {
        const data = JSON.parse(entry.text) as { projects?: ProjectEntry[]; submissions?: SubmissionEntry[] };
        report =
          kind === "projects" ? importProjects(data.projects ?? [], options) : importSubmissions(data.submissions ?? [], options);
      } else if (kind === "submittable") {
        report = importSubmittableCsv(entry.text, options);
      } else if (kind === "filmfreeway-page") {
        report = importFilmFreewayPage(entry.text, options);
      } else {
        report = importFilmFreewayTable(entry.text, options);
      }
      reports.push({ ...report, file: entry.file, kind });
    }
  }
  for (const entry of classified.filter((candidate) => candidate.kind === "unknown")) {
    reports.push({
      created: [],
      skipped: [],
      errors: [`${path.basename(entry.file)}: ${entry.error ?? "not a list this app can read"}`],
      file: entry.file,
      kind: "unknown",
    });
  }
  for (const entry of classified.filter((candidate) => candidate.kind === "share")) {
    const share = importShareFile(JSON.parse(entry.text), options);
    reports.push({
      file: entry.file,
      kind: "share",
      created: share.projectsCreated,
      skipped: share.projectsMatched,
      errors: share.errors,
    });
  }
  return reports;
}

/** Imports every list in the documents folder's Imports. */
export function importFromDocuments(options: { dry?: boolean; dir?: string } = {}): FileReport[] {
  const files = listImportFiles(options.dir).filter((entry) => entry.kind !== "unknown");
  return importTexts(
    files.map((entry) => ({ file: entry.file, text: readFileSync(entry.file, "utf8") })),
    options,
  );
}
