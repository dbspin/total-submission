import { eq } from "drizzle-orm";

import { notSample } from "@/server/sample/sample-data";
import { getDb } from "../db";
import { projectSubmissions, projects, type SubmissionKind, type SubmissionStatus } from "../db/schema";
import { addSubmission, isDeletedProjectTitle } from "../projects/service";
import { importProjects, type ImportReport } from "./manifests";

/**
 * Imports the CSV that Submittable gives a submitter: My Submissions → the
 * Download icon saves every submission currently shown as a .csv.
 *
 * Submittable does not publish the export's column names, so columns are found
 * by what their header says ("Title", "Organization", "Status", "Date"…), not by
 * position. A file whose header doesn't look like this is reported, not guessed.
 *
 * Each submission's title becomes a project (made if missing, format "other",
 * tagged "Submittable" so it is easy to tidy later) and each row a submission
 * to the organization. Re-importing a newer export is safe: a submission that
 * is already here is matched by project, outlet and date, and only its status
 * is brought up to date.
 */

export type SubmittableRow = {
  title: string;
  outlet: string;
  form: string | null;
  status: SubmissionStatus;
  rawStatus: string;
  submittedAt: string | null;
  respondedAt: string | null;
  feeCents: number | null;
  kind: SubmissionKind;
  /** The title cell as Submittable gave it, when it had to be replaced. */
  rawTitle?: string;
};

/**
 * RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes, BOM.
 * Pass "\t" for tab-separated text (what a copied table pastes as).
 */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

type Columns = {
  title: number;
  outlet: number;
  status: number;
  form?: number;
  submitted?: number;
  updated?: number;
  fee?: number;
};

const norm = (value: string) => value.toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Finds the columns by header text; null when this isn't a Submittable export. */
export function findColumns(header: string[]): Columns | null {
  const names = header.map(norm);
  const find = (test: (name: string) => boolean, taken: number[] = []) => {
    const index = names.findIndex((name, i) => !taken.includes(i) && test(name));
    return index >= 0 ? index : undefined;
  };
  const title = find((n) => n === "title" || n === "submission title" || n === "submission name" || n === "submission");
  const outlet = find((n) => /\b(organi[sz]ation|publisher|organi[sz]ation name|company)\b/.test(n));
  const status = find((n) => n === "status" || n.endsWith(" status"));
  if (title === undefined || outlet === undefined || status === undefined) return null;
  const used = [title, outlet, status];
  const form = find((n) => /\b(form|category|opportunity|project|call|program)\b/.test(n), used);
  const submitted = find((n) => /\b(submitted|date submitted|submission date|created)\b/.test(n) || n === "date", used);
  const updated = find((n) => /\b(updated|modified|last activity|status date|decision date)\b/.test(n), used);
  const fee = find((n) => /\b(fee|amount|paid|payment)\b/.test(n), used);
  return { title, outlet, status, form, submitted, updated, fee };
}

/**
 * A project title needs at least one letter. Submittable shows whatever the
 * submitter typed, and some titles are only numbers ("2270", "0206"); those
 * get a readable stand-in instead, for the person to rename.
 */
export const looksLikeTitle = (value: string) => /\p{L}/u.test(value);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** ISO, M/D/YYYY (Submittable is American) or "Jan 5, 2024" → YYYY-MM-DD. */
export function parseDate(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  let m = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    let month = +m[1];
    let day = +m[2];
    if (month > 12 && day <= 12) [month, day] = [day, month];
    return `${year}-${pad(month)}-${pad(day)}`;
  }
  m = text.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS.includes(m[1].toLowerCase())) {
    return `${m[3]}-${pad(MONTHS.indexOf(m[1].toLowerCase()) + 1)}-${pad(+m[2])}`;
  }
  m = text.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})/);
  if (m && MONTHS.includes(m[2].toLowerCase())) {
    return `${m[3]}-${pad(MONTHS.indexOf(m[2].toLowerCase()) + 1)}-${pad(+m[1])}`;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

/**
 * Submittable's statuses for a submitter: Received, In-Progress, Declined,
 * Accepted, Completed, Withdrawn. "Completed" only means the organization has
 * finished with it, so it never counts as accepted. It comes in as rejected,
 * and a re-import leaves a status already recorded alone.
 */
export function mapStatus(raw: string): SubmissionStatus {
  const s = norm(raw);
  if (/declin|reject|not selected|unsuccessful|complet/.test(s)) return "rejected";
  if (/accept|award|approv|select/.test(s)) return "accepted";
  if (/withdr/.test(s)) return "withdrawn";
  return "sent";
}

/** A guess from the outlet and call names; the default is a publication. */
export function guessKind(text: string): SubmissionKind {
  const s = text.toLowerCase();
  if (/festival/.test(s)) return "festival";
  if (/\b(fund|funding|grant|bursar|award|scheme|commission|residenc|fellowship|arts council)/.test(s)) return "funding";
  if (/\b(competition|contest|prize|lab)\b/.test(s)) return "competition";
  if (/\b(agent|agency|literary management)\b/.test(s)) return "agent";
  if (/\b(rt[eé]|bbc|channel 4|tg4|broadcast)\b/.test(s)) return "broadcaster";
  return "publication";
}

export const parseFee = (value: string | undefined) => {
  const m = (value ?? "").replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  if (!m) return null;
  const cents = Math.round(parseFloat(m[1]) * 100);
  return cents > 0 ? cents : null;
};

/** True when the first row of a CSV looks like a Submittable export. */
export function isSubmittableCsv(text: string): boolean {
  const rows = parseCsv(text.slice(0, 4000));
  return rows.length > 0 && findColumns(rows[0]) !== null;
}

export function readSubmittableCsv(text: string): { rows: SubmittableRow[]; errors: string[] } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], errors: ["the file is empty"] };
  const cols = findColumns(table[0]);
  if (!cols) {
    return {
      rows: [],
      errors: [`not a Submittable export — columns were: ${table[0].join(", ").slice(0, 200)}`],
    };
  }
  const rows: SubmittableRow[] = [];
  const errors: string[] = [];
  const cell = (row: string[], index?: number) => (index === undefined ? "" : (row[index] ?? "").trim());
  table.slice(1).forEach((row, i) => {
    const rawTitle = cell(row, cols.title);
    const outlet = cell(row, cols.outlet);
    const title = rawTitle && !looksLikeTitle(rawTitle) ? `Untitled (${outlet || rawTitle})` : rawTitle;
    if (!title || !outlet) {
      errors.push(`row ${i + 2}: no ${title ? "organization" : "title"}`);
      return;
    }

    const rawStatus = cell(row, cols.status);
    const status = mapStatus(rawStatus);
    const form = cell(row, cols.form) || null;
    rows.push({
      title,
      outlet,
      form,
      status,
      rawStatus,
      submittedAt: parseDate(cell(row, cols.submitted)),
      respondedAt: status === "sent" ? null : parseDate(cell(row, cols.updated)),
      feeCents: parseFee(cell(row, cols.fee)),
      kind: guessKind(`${outlet} ${form ?? ""}`),
      ...(title !== rawTitle ? { rawTitle } : {}),
    });
  });
  return { rows, errors };
}

const loose = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** "The Baltimore Review" and "Baltimore Review", "Granta" and "Granta Magazine" are one outlet. */
const outletKey = (value: string) => loose(value).replace(/^the /, "").replace(/ magazine$/, "");
const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "");
const noon = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00`) : null);

/** Brings a Submittable export into projects and their submissions. */
export function importSubmittableCsv(text: string, options: { dry?: boolean } = {}): ImportReport {
  const { rows: allRows, errors } = readSubmittableCsv(text);
  const report: ImportReport = { created: [], skipped: [], errors: [...errors] };
  // A project deleted on purpose stays deleted: its rows are not imported again.
  const rows = allRows.filter((row) => !isDeletedProjectTitle(row.title));
  const dropped = [...new Set(allRows.filter((row) => isDeletedProjectTitle(row.title)).map((row) => row.title))];
  report.skipped.push(...dropped.map((title) => `${title} — project deleted earlier, not brought back`));
  if (rows.length === 0) return report;

  const db = getDb();
  const existing = db
    .select({
      id: projectSubmissions.id,
      projectId: projectSubmissions.projectId,
      outlet: projectSubmissions.outlet,
      status: projectSubmissions.status,
      submittedAt: projectSubmissions.submittedAt,
    })
    .from(projectSubmissions)
    .all();
  // A submission already here, to the same outlet on the same day, wins over
  // the title: the person may have renamed its project since.
  const findSameDay = (row: SubmittableRow) =>
    row.submittedAt
      ? existing.find(
          (candidate) => outletKey(candidate.outlet) === outletKey(row.outlet) && day(candidate.submittedAt) === row.submittedAt,
        )
      : undefined;

  // 1. Projects: one per distinct title of a row not already here; existing ones (loosely matched) are kept.
  const fresh = rows.filter((row) => !findSameDay(row));
  const titles = [...new Map(fresh.map((row) => [loose(row.title), row.title])).values()];
  const projectReport = importProjects(
    titles.map((title) => ({ title, format: "other", stage: "submitted", tags: ["Submittable"] })),
    options,
  );
  report.created.push(...projectReport.created.map((title) => `new project: ${title}`));
  report.errors.push(...projectReport.errors);

  // 2. Submissions, matched to an existing one by project, outlet and date.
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

  for (const row of rows) {
    const sameDay = findSameDay(row);
    const project = sameDay ? (all.find((p) => p.id === sameDay.projectId) ?? resolve(row.title)) : resolve(row.title);
    const label = `${row.title} → ${row.outlet}`;
    if (!project) {
      // Only in a dry run, where the project was not made yet.
      report.created.push(`${label} (${row.status})`);
      continue;
    }
    const match = sameDay ?? existing.find(
      (candidate) =>
        candidate.projectId === project.id &&
        outletKey(candidate.outlet) === outletKey(row.outlet) &&
        (day(candidate.submittedAt) === (row.submittedAt ?? "") || !candidate.submittedAt || !row.submittedAt),
    );
    if (match) {
      // "Completed" says nothing about the outcome, so it never replaces one.
      if (match.status === row.status || /complet/i.test(row.rawStatus)) {
        report.skipped.push(`${label} — already recorded`);
      } else {
        if (!options.dry) {
          db.update(projectSubmissions)
            .set({ status: row.status, respondedAt: noon(row.respondedAt), updatedAt: new Date() })
            .where(eq(projectSubmissions.id, match.id))
            .run();
        }
        report.created.push(`${label}: ${match.status} → ${row.status}`);
        match.status = row.status;
      }
      continue;
    }
    if (!options.dry) {
      const id = addSubmission({
        projectId: project.id,
        outlet: row.outlet,
        kind: row.kind,
        status: row.status,
        submittedAt: noon(row.submittedAt),
        respondedAt: noon(row.respondedAt),
        feeCents: row.feeCents,
        notes: [
          row.form ? `Submittable: ${row.form}` : "From Submittable",
          row.rawStatus ? `(status “${row.rawStatus}”)` : "",
          row.rawTitle ? `— titled “${row.rawTitle}” on Submittable` : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
      existing.push({ id, projectId: project.id, outlet: row.outlet, status: row.status, submittedAt: noon(row.submittedAt) });
    }
    report.created.push(`${label} (${row.status})`);
  }
  return report;
}
