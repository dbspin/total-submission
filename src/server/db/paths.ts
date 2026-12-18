import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Single source of truth for on-disk locations.
 *
 * Dev  : ./data
 * Installed: ~/Library/Application Support/Total Submission
 *
 * TOTAL_SUBMISSION_DATA_DIR overrides both.
 */
export function dataRoot(): string {
  const override = process.env.TOTAL_SUBMISSION_DATA_DIR;
  if (override && override.trim().length > 0) {
    return path.resolve(override);
  }
  return path.resolve(process.cwd(), "data");
}

export function dbPath(): string {
  return process.env.TOTAL_SUBMISSION_DB ?? path.join(dataRoot(), "app.db");
}

export function filesDir(): string {
  return path.join(dataRoot(), "files");
}

export function rawDir(): string {
  return path.join(dataRoot(), "raw");
}

export function backupsDir(): string {
  return path.join(dataRoot(), "backups");
}

/** Creates every directory the app writes to. Safe to call repeatedly. */
export function ensureDataDirs(): void {
  for (const dir of [dataRoot(), filesDir(), rawDir(), backupsDir(), path.dirname(dbPath())]) {
    mkdirSync(dir, { recursive: true });
  }
}

/**
 * The person's own folder of source material: import lists, the aliases the
 * file importer uses, saved pages. It is theirs, not the app's — readable in
 * Finder, kept out of the code repository. To keep it the same on two Macs,
 * move it into iCloud Drive and leave a link at this path.
 *
 * macOS: ~/Documents/Total Submission. Elsewhere: <data folder>/documents.
 * TOTAL_SUBMISSION_DOCUMENTS_DIR overrides both.
 */
export function documentsDir(): string {
  const override = process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR;
  if (override && override.trim().length > 0) return path.resolve(override);
  if (process.platform === "darwin") return path.join(os.homedir(), "Documents", "Total Submission");
  return path.join(dataRoot(), "documents");
}

/** JSON lists the importer reads (projects, submissions, file aliases). */
export function importsDir(): string {
  return path.join(documentsDir(), "Imports");
}

const DOCUMENTS_README = `Total Submission — your documents

This folder belongs to you, not to the app's code. The app reads it; it never
uploads it anywhere.

Imports/
  Lists to bring into the app, as JSON, Submittable exports (.csv) and
  FilmFreeway submission sheets (.csv or .tsv). Settings → "Import from your
  documents" reads every .json, .csv and .tsv file here. Re-importing is safe:
  anything already in the app is skipped.

    { "projects":    [ { "title", "format", "stage", "disciplines", "tags",
                         "logline", "synopsis" } ] }
    { "submissions": [ { "project", "outlet", "kind", "status",
                         "submitted_at", "responded_at", "fee_cents",
                         "response", "url", "notes" } ] }

  Submittable: on submittable.com open My Submissions, clear any filters, press
  the Download icon and put the .csv here. Each title becomes a project (if it
  isn't one already) and each row a submission. Drop in a newer export later
  and statuses are brought up to date.

  FilmFreeway: it gives filmmakers no export, so keep a sheet of your festival
  submissions instead. Settings → "Start a FilmFreeway sheet" puts one here
  with these columns (only Project, Festival and a status are required; the
  column order doesn't matter, and a sheet saved from Numbers, Excel or Google
  Sheets as .csv works):

    Project, Festival, Category, Date Submitted, Submission Status,
    Judging Status, Fee, Notification Date, Tracking Number, Project Type,
    Runtime

  Use FilmFreeway's own words: Submission Status is In Consideration,
  Incomplete, Disqualified or Withdrawn; Judging Status is Undecided,
  Selected, Not Selected, Award Winner, Finalist, Semi-Finalist,
  Quarter-Finalist, Nominee or Honorable Mention. Every film becomes a project
  (tagged FilmFreeway) and every row a festival submission; a placing such as
  Finalist is kept as the response. Update the sheet and import again to bring
  statuses up to date.

  file-aliases.json (optional) helps the file importer match file names to
  projects:  { "stripPrefixes": ["Your Name "], "aliases": { "file name": "Project title" } }

Your projects and applications themselves live in the app's database and move
between Macs with Settings → "Sync between computers".
`;

/** The header row of a blank FilmFreeway submissions sheet; see the README above. */
export const FILMFREEWAY_SHEET_HEADER =
  "Project,Festival,Category,Date Submitted,Submission Status,Judging Status,Fee,Notification Date,Tracking Number,Project Type,Runtime\n";

/** Creates the documents folder and its README on first run. Never overwrites. */
export function ensureDocumentsDir(): void {
  try {
    mkdirSync(importsDir(), { recursive: true });
    const readme = path.join(documentsDir(), "README.txt");
    if (!existsSync(readme)) writeFileSync(readme, DOCUMENTS_README);
  } catch (error) {
    console.warn("[paths] could not create the documents folder", error);
  }
}
