import { eq } from "drizzle-orm";

import { notSample } from "@/server/sample/sample-data";
import { getDb } from "../db";
import { projectSubmissions, projects, type SubmissionKind, type SubmissionStatus } from "../db/schema";
import type { ProjectFormatValue } from "../projects/constants";
import { addSubmission, isDeletedProjectTitle } from "../projects/service";
import { composeSynopsis, fillProjectDetails, loadProjectRows } from "./filmfreeway-pages";
import { importProjects, type ImportReport } from "./manifests";
import { parseCsv, parseDate, parseFee } from "./submittable";

/**
 * Imports a filmmaker's FilmFreeway festival submissions from a spreadsheet.
 *
 * FilmFreeway gives festivals an export but gives filmmakers none (checked Dec
 * 2026: its help centre's export articles are all for festivals, and its API
 * is festival-only). So this reads any .csv or .tsv whose header names a film
 * and a festival, the columns FilmFreeway's My Submissions page shows:
 *
 *   Project, Festival, Category, Date Submitted, Submission Status,
 *   Judging Status, Fee, Notification Date, Tracking Number,
 *   Project Type, Runtime
 *
 * Columns are found by what their header says, in any order; only Project,
 * Festival and one of the two statuses are required. A table copied from a web
 * page and pasted into a text file is tab-separated, so tabs work too.
 *
 * Each film becomes a project (made if missing, tagged "FilmFreeway") and each
 * row a festival submission. Re-importing a newer sheet is safe: a submission
 * already here is matched by film, festival, date and category, and only its
 * status is brought up to date.
 */

export type FilmFreewayRow = {
  title: string;
  festival: string;
  category: string | null;
  status: SubmissionStatus;
  submissionStatus: string;
  judgingStatus: string;
  submittedAt: string | null;
  respondedAt: string | null;
  feeCents: number | null;
  tracking: string | null;
  format: ProjectFormatValue;
  kind: SubmissionKind;
  logline: string | null;
  synopsis: string | null;
  genre: string | null;
  year: string | null;
  runtime: string | null;
};

type Columns = {
  title: number;
  festival: number;
  submissionStatus?: number;
  judgingStatus?: number;
  category?: number;
  submitted?: number;
  notified?: number;
  fee?: number;
  tracking?: number;
  type?: number;
  runtime?: number;
  logline?: number;
  synopsis?: number;
  genre?: number;
  year?: number;
};

const norm = (value: string) => value.toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Finds the columns by header text; null when this isn't a list of festival submissions. */
export function findFilmFreewayColumns(header: string[]): Columns | null {
  const names = header.map(norm);
  const taken: number[] = [];
  const find = (test: (name: string) => boolean) => {
    const index = names.findIndex((name, i) => !taken.includes(i) && test(name));
    if (index < 0) return undefined;
    taken.push(index);
    return index;
  };
  const festival = find((n) => /\b(festival|festival name|event|competition)\b/.test(n) && !/\bdate\b/.test(n));
  const judgingStatus = find((n) => /\b(judging|result|decision|outcome)\b/.test(n) && !/\bdate\b/.test(n));
  const submissionStatus = find((n) => n === "status" || n === "submission status" || n.endsWith(" status"));
  const tracking = find((n) => /\b(tracking|submission id|submission number|reference)\b/.test(n));
  const type = find((n) => n === "project type" || n === "type" || n === "format" || n === "film type");
  const title = find(
    (n) =>
      /^(project|film|movie|screenplay|work)( title| name)?$/.test(n) ||
      n === "title" ||
      n === "project title" ||
      n === "submission",
  );
  if (title === undefined || festival === undefined) return null;
  if (submissionStatus === undefined && judgingStatus === undefined) return null;
  const category = find((n) => /\b(category|categories)\b/.test(n));
  const notified = find((n) => /\b(notification|notified|decision date|result date|responded)\b/.test(n));
  const submitted = find((n) => /\b(submitted|submission date|date submitted|entered)\b/.test(n) || n === "date");
  const fee = find((n) => /\b(fee|amount|paid|price|cost)\b/.test(n));
  const runtime = find((n) => /\b(runtime|run time|duration|length)\b/.test(n));
  // Film details, which FilmFreeway's own submissions export does not carry but a hand-made sheet can.
  const logline = find((n) => /\blog ?line\b|\btagline\b|\bone line\b/.test(n));
  const synopsis = find((n) => /\b(synopsis|summary|description|blurb)\b/.test(n));
  const genre = find((n) => /\bgenres?\b/.test(n));
  const year = find((n) => n === "year" || n === "completion year" || n === "release year" || n === "year completed");
  return { title, festival, submissionStatus, judgingStatus, category, submitted, notified, fee, tracking, type, runtime, logline, synopsis, genre, year };
}

/**
 * FilmFreeway has two statuses per submission (its help centre, "What do the
 * different Submissions Statuses and Judging Statuses mean?"):
 *
 *   Submission: In Consideration, Incomplete, Disqualified, Withdrawn
 *   Judging:    Undecided, Selected, Not Selected, Award Winner, Finalist,
 *               Semi-Finalist, Quarter-Finalist, Nominee, Honorable Mention
 *
 * A withdrawal wins; then any judging result; every placing (finalist,
 * nominee, honourable mention…) is a success, so it counts as accepted and the
 * exact placing is kept as the response.
 */
export function mapFilmFreewayStatus(submission: string, judging: string): SubmissionStatus {
  const sub = norm(submission);
  const judge = norm(judging);
  if (/withdr/.test(sub) || /withdr/.test(judge)) return "withdrawn";
  if (/\bnot selected\b|unsuccessful|declin|reject|not accepted/.test(judge)) return "rejected";
  if (/select|award|winner|finalist|nominee|nominat|honou?rable|mention|accept|laurel|official/.test(judge)) {
    return "accepted";
  }
  if (/disqualif/.test(sub)) return "rejected";
  // A sheet with a single Status column may hold the judging result there.
  if (judging === "" && submission !== "") {
    if (/\bnot selected\b/.test(sub)) return "rejected";
    if (/select|award|winner|finalist|nominee|honou?rable/.test(sub)) return "accepted";
  }
  return "sent";
}

/** Minutes from "12:34", "1:32:00", "95 min" or "12"; null when unreadable. */
export function parseRuntime(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  let m = text.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
  if (m) return +m[1] * 60 + +m[2] + +m[3] / 60;
  m = text.match(/^(\d+):(\d{1,2})$/);
  if (m) return +m[1] + +m[2] / 60;
  m = text.match(/(\d+)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*m)?/i);
  if (m) return +m[1] * 60 + (m[2] ? +m[2] : 0);
  m = text.match(/(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

/** FilmFreeway's project types (and a runtime, when the type is missing) → the app's formats. */
export function guessFormat(type: string, runtime: string): ProjectFormatValue {
  const t = type.toLowerCase();
  if (/screenplay|script|teleplay/.test(t)) return "screenplay";
  if (/document/.test(t)) return "documentary";
  if (/anim/.test(t)) return "animation";
  if (/feature/.test(t)) return "feature";
  if (/short/.test(t)) return "short";
  if (/series|pilot|episod|\btv\b|television/.test(t)) return "tv_drama";
  if (/music video|experimental|video art|installation|vr|immersive/.test(t)) return "experimental";
  if (/podcast|audio|radio/.test(t)) return "radio";
  const minutes = parseRuntime(runtime);
  if (minutes !== null && minutes > 0) return minutes >= 40 ? "feature" : "short";
  return "other";
}

/** Film festivals by default; screenplay contests, labs and pitches are competitions. */
export function guessFestivalKind(festival: string, category: string): SubmissionKind {
  const s = `${festival} ${category}`.toLowerCase();
  if (/\bfestival\b|\bfest\b|filmfest/.test(festival.toLowerCase())) return "festival";
  if (/screenplay|script|competition|contest|\blab\b|pitch/.test(s)) return "competition";
  if (/\b(fund|grant|bursar|fellowship|residenc)/.test(s)) return "funding";
  return "festival";
}

/** A comma- or tab-separated table, judged by which delimiter splits its header best. */
function readTable(text: string): string[][] {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  return parseCsv(text, tabs > commas ? "\t" : ",");
}

/** True when the first row of a table looks like a list of FilmFreeway submissions. */
export function isFilmFreewayTable(text: string): boolean {
  const rows = readTable(text.slice(0, 4000));
  return rows.length > 0 && findFilmFreewayColumns(rows[0]) !== null;
}

export function readFilmFreewayTable(text: string): { rows: FilmFreewayRow[]; errors: string[] } {
  const table = readTable(text);
  if (table.length === 0) return { rows: [], errors: ["the file is empty"] };
  const cols = findFilmFreewayColumns(table[0]);
  if (!cols) {
    return {
      rows: [],
      errors: [
        `not a list of festival submissions: it needs Project, Festival and Status columns, and has ${table[0]
          .join(", ")
          .slice(0, 200)}`,
      ],
    };
  }
  const rows: FilmFreewayRow[] = [];
  const errors: string[] = [];
  const cell = (row: string[], index?: number) => (index === undefined ? "" : (row[index] ?? "").trim());
  table.slice(1).forEach((row, i) => {
    const title = cell(row, cols.title);
    const festival = cell(row, cols.festival);
    if (!title || !festival) {
      errors.push(`row ${i + 2}: no ${title ? "festival" : "film"}`);
      return;
    }
    const submissionStatus = cell(row, cols.submissionStatus);
    const judgingStatus = cell(row, cols.judgingStatus);
    const status = mapFilmFreewayStatus(submissionStatus, judgingStatus);
    const category = cell(row, cols.category) || null;
    rows.push({
      title,
      festival,
      category,
      status,
      submissionStatus,
      judgingStatus,
      submittedAt: parseDate(cell(row, cols.submitted)),
      respondedAt: status === "sent" ? null : parseDate(cell(row, cols.notified)),
      feeCents: parseFee(cell(row, cols.fee)),
      tracking: cell(row, cols.tracking) || null,
      format: guessFormat(cell(row, cols.type), cell(row, cols.runtime)),
      kind: guessFestivalKind(festival, category ?? ""),
      logline: cell(row, cols.logline) || null,
      synopsis: cell(row, cols.synopsis) || null,
      genre: cell(row, cols.genre) || null,
      year: cell(row, cols.year) || null,
      runtime: cell(row, cols.runtime) || null,
    });
  });
  return { rows, errors };
}

const loose = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "");
const noon = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00`) : null);

/** The judging placing worth keeping, e.g. "Semi-Finalist"; null while undecided. */
const placing = (row: FilmFreewayRow) => {
  const judging = row.judgingStatus || (row.status === "sent" ? "" : row.submissionStatus);
  return judging && !/undecided/i.test(judging) ? judging : null;
};

const notesFor = (row: FilmFreewayRow) =>
  [
    row.category ? `FilmFreeway: ${row.category}` : "From FilmFreeway",
    row.tracking ? `(tracking ${row.tracking})` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** Brings a FilmFreeway submissions sheet into projects and their submissions. */
export function importFilmFreewayTable(text: string, options: { dry?: boolean } = {}): ImportReport {
  const { rows: allRows, errors } = readFilmFreewayTable(text);
  const report: ImportReport = { created: [], skipped: [], errors: [...errors] };
  // A project deleted on purpose stays deleted: its rows are not imported again.
  const rows = allRows.filter((row) => !isDeletedProjectTitle(row.title));
  const dropped = [...new Set(allRows.filter((row) => isDeletedProjectTitle(row.title)).map((row) => row.title))];
  report.skipped.push(...dropped.map((title) => `${title} — project deleted earlier, not brought back`));
  if (rows.length === 0) return report;

  // 1. Projects: one per film, its format from its first row with one; existing ones are kept as they are.
  const filmsByTitle = new Map<string, FilmFreewayRow>();
  for (const row of rows) {
    const seen = filmsByTitle.get(loose(row.title));
    if (!seen || (seen.format === "other" && row.format !== "other")) filmsByTitle.set(loose(row.title), row);
  }
  const films = [...filmsByTitle.values()];
  const projectReport = importProjects(
    films.map((row) => ({ title: row.title, format: row.format, stage: "submitted", tags: ["FilmFreeway"] })),
    options,
  );
  report.created.push(...projectReport.created.map((title) => `new project: ${title}`));
  report.errors.push(...projectReport.errors);

  // 2. Submissions, matched by film, festival, date and (when both have one) category.
  const db = getDb();
  const all = db.select({ id: projects.id, title: projects.title }).from(projects).where(notSample(projects.id)).all();
  const byTitle = new Map(all.map((row) => [loose(row.title), row]));
  const resolve = (title: string) => {
    const key = loose(title);
    const exact = byTitle.get(key);
    if (exact) return exact;
    for (const [candidate, row] of byTitle) {
      if (candidate.startsWith(`${key} `) || key.startsWith(`${candidate} `)) return row;
    }
    return null;
  };
  const existing = db
    .select({
      id: projectSubmissions.id,
      projectId: projectSubmissions.projectId,
      outlet: projectSubmissions.outlet,
      status: projectSubmissions.status,
      response: projectSubmissions.response,
      notes: projectSubmissions.notes,
      submittedAt: projectSubmissions.submittedAt,
    })
    .from(projectSubmissions)
    .all();

  for (const row of rows) {
    const project = resolve(row.title);
    const label = `${row.title} → ${row.festival}${row.category ? ` (${row.category})` : ""}`;
    if (!project) {
      // Only in a dry run, where the project was not made yet.
      report.created.push(`${label}: ${row.status}`);
      continue;
    }
    const sameDay = (candidate: (typeof existing)[number]) =>
      day(candidate.submittedAt) === (row.submittedAt ?? "") || !candidate.submittedAt || !row.submittedAt;
    const candidates = existing.filter(
      (candidate) =>
        candidate.projectId === project.id && loose(candidate.outlet) === loose(row.festival) && sameDay(candidate),
    );
    const category = row.category ? loose(row.category) : null;
    const notesOf = (candidate: (typeof existing)[number]) => loose(candidate.notes ?? "");
    // Two categories at one festival are two submissions; a hand-entered row without one matches either.
    const match =
      (category && candidates.find((candidate) => notesOf(candidate).includes(category))) ||
      candidates.find((candidate) => !category || !notesOf(candidate).includes("filmfreeway"));
    const response = placing(row);
    if (match) {
      if (match.status === row.status && (match.response ?? null) === (response ?? match.response ?? null)) {
        report.skipped.push(`${label}: already recorded`);
      } else {
        if (!options.dry) {
          db.update(projectSubmissions)
            .set({
              status: row.status,
              response: response ?? match.response,
              respondedAt: noon(row.respondedAt),
              updatedAt: new Date(),
            })
            .where(eq(projectSubmissions.id, match.id))
            .run();
        }
        report.created.push(`${label}: ${match.status} → ${row.status}${response ? ` (${response})` : ""}`);
        match.status = row.status;
        match.response = response ?? match.response;
      }
      continue;
    }
    if (!options.dry) {
      const id = addSubmission({
        projectId: project.id,
        outlet: row.festival,
        kind: row.kind,
        status: row.status,
        submittedAt: noon(row.submittedAt),
        respondedAt: noon(row.respondedAt),
        feeCents: row.feeCents,
        response,
        notes: notesFor(row),
      });
      existing.push({
        id,
        projectId: project.id,
        outlet: row.festival,
        status: row.status,
        response,
        notes: notesFor(row),
        submittedAt: noon(row.submittedAt),
      });
    }
    report.created.push(`${label}: ${row.status}${response ? ` (${response})` : ""}`);
  }

  // 3. Film details, when the sheet has them: fills blanks and the old placeholder, never the person's own words.
  {
    const rowsForDetails = loadProjectRows();
    for (const film of films) {
      if (!film.logline && !film.synopsis && !film.genre && !film.year && !film.runtime) continue;
      const result = fillProjectDetails(
        {
          title: film.title,
          logline: film.logline,
          synopsis: composeSynopsis({
            synopsis: film.synopsis ?? film.logline,
            year: film.year,
            runtime: film.runtime,
            genres: film.genre ? film.genre.split(/[,;/]/).map((g) => g.trim()).filter(Boolean) : [],
          }),
        },
        rowsForDetails,
        options,
      );
      if (result && result.filled.length > 0) report.created.push(`${result.title}: filled ${result.filled.join(" and ")}`);
    }
  }
  return report;
}
