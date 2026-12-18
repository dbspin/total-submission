/**
 * Import projects and writing submissions from JSON lists.
 *
 *   npm run import:projects -- --dry          # preview every list in your documents folder
 *   npm run import:projects                   # import them
 *   npm run import:projects -- --file x.json  # one list, anywhere
 *
 * The lists are personal, so they live in your documents folder
 * (~/Documents/Total Submission/Imports on a Mac), never in this repository.
 * Settings → "Import from your documents" does the same from inside the app.
 * Installed app's database:
 *   TOTAL_SUBMISSION_DATA_DIR="$HOME/Library/Application Support/Total Submission/data" npm run import:projects -- --dry
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { closeDb } from "../src/server/db";
import { importsDir } from "../src/server/db/paths";
import {
  importFromDocuments,
  importProjects,
  importSubmissions,
  type FileReport,
} from "../src/server/imports/manifests";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const fileIndex = args.indexOf("--file");

let reports: FileReport[];
if (fileIndex >= 0 && args[fileIndex + 1]) {
  const file = path.resolve(args[fileIndex + 1]);
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (Array.isArray(data.projects)) reports = [{ ...importProjects(data.projects, { dry }), file, kind: "projects" }];
  else if (Array.isArray(data.submissions))
    reports = [{ ...importSubmissions(data.submissions, { dry }), file, kind: "submissions" }];
  else {
    console.error(`${file} has neither a "projects" nor a "submissions" array.`);
    process.exit(1);
  }
} else {
  console.log(`reading ${importsDir()}`);
  reports = importFromDocuments({ dry });
  if (reports.length === 0) console.log("no lists found there");
}

let errors = 0;
for (const report of reports) {
  const verb = dry ? "would add" : "added";
  console.log(`${path.basename(report.file)}: ${verb} ${report.created.length} ${report.kind}, skipped ${report.skipped.length}`);
  for (const line of report.created.slice(0, 10)) console.log(`  + ${line}`);
  if (report.created.length > 10) console.log(`  … ${report.created.length - 10} more`);
  for (const line of report.skipped.slice(0, 10)) console.log(`  = ${line}`);
  for (const line of report.errors) console.error(`  ! ${line}`);
  errors += report.errors.length;
}

closeDb();
process.exit(errors > 0 ? 1 : 0);
