/**
 * Smoke test for sample data, in a throwaway database.
 *
 *   npx tsx scripts/sample-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-sample-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb, getDb, getSqlite } = await import("../src/server/db");
const { applications, events, jobs, opportunities, projects } = await import("../src/server/db/schema");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { createProject } = await import("../src/server/projects/service");
const { clearSampleData, loadSampleData, sampleDataLoaded } = await import("../src/server/sample/sample-data");
const { buildSnapshot } = await import("../src/server/sync/engine");
const { buildShareFile } = await import("../src/server/share/share");
const { createApplicationFromOpportunity } = await import("../src/server/applications/service");
const { needsFirstRunSetup } = await import("../src/server/profile");
ensureDataDirs();

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};
const db = getDb();
const count = (rows: unknown[]) => rows.length;

check("starts empty", !sampleDataLoaded() && needsFirstRunSetup());
const mine = createProject({ title: "My Real Film", format: "short" });
const realOpps = count(db.select().from(opportunities).all());

loadSampleData();
loadSampleData(); // twice is fine
check("loaded", sampleDataLoaded());
check("projects added", count(db.select().from(projects).all()) === 4);
check("jobs and events added", count(db.select().from(jobs).all()) >= 3 && count(db.select().from(events).all()) >= 3);

// An application the person starts from a sample call.
const fromSample = createApplicationFromOpportunity("sample-opp-writers-bursary");
check("application from sample call made", Boolean(fromSample));

const snapshot = buildSnapshot();
const leaked = JSON.stringify(snapshot).includes("sample-");
check("sync snapshot has no sample rows", !leaked);
check("sync snapshot keeps the real project", snapshot.tables.projects.some((r) => r.id === mine));

const share = buildShareFile({ formats: "all", submissions: true, notes: false } as never);
check("share file has only the real project", share.projects.length === 1 && share.projects[0].title === "My Real Film");

clearSampleData();
check("cleared", !sampleDataLoaded());
const left = db.select().from(projects).all();
check("real project survives", left.length === 1 && left[0].id === mine);
check("no sample rows remain anywhere", ["sources", "opportunities", "jobs", "events", "projects", "applications", "application_requirements", "project_submissions", "research_notes", "sync_tombstones"].every((t) =>
  (getSqlite().prepare(`SELECT count(*) AS n FROM ${t} WHERE ${t === "sync_tombstones" ? "row_id" : "id"} LIKE 'sample-%'`).get() as { n: number }).n === 0));
check("application from sample call went with it", count(db.select().from(applications).all()) === 0);
check("real opportunities untouched", count(db.select().from(opportunities).all()) === realOpps);

closeDb();
if (failures) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("sample data ok");
