/**
 * Smoke test for the Submittable CSV import, on a made-up export in a throwaway database.
 *
 *   npx tsx scripts/submittable-smoke.ts
 */
import { eq } from "drizzle-orm";

import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-submittable-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { projectSubmissions, projects } = await import("../src/server/db/schema");
const { importSubmittableCsv, readSubmittableCsv, isSubmittableCsv } = await import(
  "../src/server/imports/submittable"
);

const { ensureDataDirs } = await import("../src/server/db/paths");
ensureDataDirs();

const first = `\uFEFFTitle,Organization,Form,Date Submitted,Status,Last Updated,Fee
"The Lighthouse, a story",Example Review,Fiction Open Call,03/14/2025,Received,03/14/2025,$3.00
Night Ferry,Example Arts Fund,Project Funding Round 2,2025-01-10,Declined,2025-04-02,
"Night Ferry",Example Film Festival,Shorts 2025,"Jun 5, 2025",In-Progress,,
`;
const later = first.replace("Received,03/14/2025", "Accepted,05/20/2025");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

check("recognised as Submittable", isSubmittableCsv(first));
check("other CSVs are not", !isSubmittableCsv("name,email\na,b\n"));
const parsed = readSubmittableCsv(first);
check("three rows", parsed.rows.length === 3, JSON.stringify(parsed.errors));
check("comma in quoted title", parsed.rows[0].title === "The Lighthouse, a story");
check("US date", parsed.rows[0].submittedAt === "2025-03-14");
check("month-name date", parsed.rows[2].submittedAt === "2025-06-05");
check("fee", parsed.rows[0].feeCents === 300);
check("declined → rejected", parsed.rows[1].status === "rejected" && parsed.rows[1].respondedAt === "2025-04-02");
check("kinds", parsed.rows.map((r) => r.kind).join() === "publication,funding,festival", parsed.rows.map((r) => r.kind).join());

const dry = importSubmittableCsv(first, { dry: true });
check("dry run writes nothing", getDb().select().from(projects).all().length === 0, dry.created.join("; "));

const run1 = importSubmittableCsv(first);
const db = getDb();
check("two projects made", db.select().from(projects).all().length === 2, run1.errors.join("; "));
check("three submissions", db.select().from(projectSubmissions).all().length === 3);

const run2 = importSubmittableCsv(first);
check("re-import adds nothing", db.select().from(projectSubmissions).all().length === 3 && run2.skipped.length === 3);

const run3 = importSubmittableCsv(later);
const rows = db.select().from(projectSubmissions).all();
check("newer export updates status", rows.length === 3 && rows.some((r) => r.outlet === "Example Review" && r.status === "accepted"), run3.created.join("; "));

const { mkdirSync, writeFileSync } = await import("node:fs");
const { importsDir } = await import("../src/server/db/paths");
const { importFromDocuments, listImportFiles } = await import("../src/server/imports/manifests");
mkdirSync(importsDir(), { recursive: true });
writeFileSync(path.join(importsDir(), "submissions.csv"), later);
const listed = listImportFiles();
check("Imports folder lists the export", listed.length === 1 && listed[0].kind === "submittable" && listed[0].count === 3);
const fromDocs = importFromDocuments();
check("Settings import reads it", fromDocs.length === 1 && fromDocs[0].skipped.length === 3);

// Number-only titles: kept, under a stand-in title, and found again after a rename.
const numbered = `Title,Organization,Status,Date Submitted
0206,Example Quarterly,Completed,2025-02-02
`;
const numRows = readSubmittableCsv(numbered);
check("number-only title gets a stand-in", numRows.rows[0]?.title === "Untitled (Example Quarterly)" && numRows.rows[0]?.rawTitle === "0206");
importSubmittableCsv(numbered);
const untitled = db.select().from(projects).all().find((p) => p.title === "Untitled (Example Quarterly)");
check("stand-in project made", !!untitled);
const { updateProject } = await import("../src/server/projects/service");
updateProject(untitled!.id, { title: "Harbour Lights" });
const countBefore = db.select().from(projects).all().length;
const again = importSubmittableCsv(numbered.replace("Completed", "Declined"));
const subs = db.select().from(projectSubmissions).all().filter((r) => r.projectId === untitled!.id);
check(
  "re-import after rename finds it, no new project",
  db.select().from(projects).all().length === countBefore && subs.length === 1 && subs[0].status === "rejected",
  again.created.join("; "),
);

const done = `Title,Organization,Status,Date Submitted
Harbour Lights,The Example Quarterly Magazine,Completed,2025-02-02
`;
check("Completed is not an acceptance", readSubmittableCsv(done).rows[0]?.status === "rejected");
db.update(projectSubmissions).set({ status: "withdrawn" }).where(eq(projectSubmissions.id, subs[0].id)).run();
importSubmittableCsv(done);
const kept = db.select().from(projectSubmissions).all().filter((r) => r.projectId === untitled!.id);
check("Completed leaves a recorded status, and The/Magazine match", kept.length === 1 && kept[0].status === "withdrawn");

closeDb();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
