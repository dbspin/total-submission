/**
 * Smoke test for deleting an application, in a throwaway database.
 *
 *   npx tsx scripts/delete-application-smoke.ts
 *
 * Checks: the checklist, snapshots and attached files go with it; the call it
 * came from stays; the deletion leaves sync tombstones (and none for sample
 * rows); a clash held on it is dropped; the impact says how it is shared.
 */
import { eq } from "drizzle-orm";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-delete-app-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb, getDb, getSqlite } = await import("../src/server/db");
const schema = await import("../src/server/db/schema");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { applicationDeletionImpact, deleteApplication, takeSnapshot } = await import("../src/server/applications/service");
const { buildSnapshot } = await import("../src/server/sync/engine");
ensureDataDirs();

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};


const db = getDb();
const sql = getSqlite();
const n = (query: string, ...args: unknown[]) => (sql.prepare(query).get(...args) as { n: number }).n;

const make = (id: string) => {
  db.insert(schema.opportunities).values({ id: `opp-${id}`, title: "Example Fund", url: `https://example.org/${id}` } as never).run();
  db.insert(schema.applications).values({ id, opportunityId: `opp-${id}`, title: `App ${id}`, subjectKind: "funding" }).run();
  db.insert(schema.applicationRequirements).values({ id: `${id}-r1`, applicationId: id, label: "Statement" }).run();
  db.insert(schema.applicationRequirements).values({ id: `${id}-r2`, applicationId: id, label: "Budget" }).run();
  db.insert(schema.files).values({ id: `${id}-f1`, ownerType: "application", ownerId: id, title: "cv.pdf" }).run();
};
make("app-1");
make("app-2");
make("sample-app-3");
takeSnapshot("app-1", "first");

const impact = applicationDeletionImpact("app-1");
check("impact counts", impact.checklist === 2 && impact.files === 1 && impact.snapshots === 1 && impact.shared === null, JSON.stringify(impact));

sql.prepare(`INSERT INTO shared_spaces (id, kind, project_id, name, folder) VALUES ('sp1','application','app-2','x','/tmp/none')`).run();
check("own share is reported", applicationDeletionImpact("app-2").shared === "own");
sql.prepare(`DELETE FROM shared_spaces WHERE id = 'sp1'`).run();
db.insert(schema.projects).values({ id: "proj-1", title: "Example Project", format: "short" } as never).run();
db.update(schema.applications).set({ projectId: "proj-1" }).where(eq(schema.applications.id, "app-2")).run();
sql.prepare(`INSERT INTO shared_spaces (id, kind, project_id, name, folder) VALUES ('sp2','project','proj-1','x','/tmp/none')`).run();
check("share through the project is reported", applicationDeletionImpact("app-2").shared === "project");
sql.prepare(`DELETE FROM shared_spaces WHERE id = 'sp2'`).run();

sql.prepare(
  `INSERT INTO shared_conflicts (id, space_id, table_name, row_id, label, local_json, remote_json, remote_member)
   VALUES ('c1','sp1','application_requirements','app-1-r1','Statement','{}','{}','Sam')`,
).run();

check("delete returns true", deleteApplication("app-1"));
check("application gone", n(`SELECT COUNT(*) AS n FROM applications WHERE id = 'app-1'`) === 0);
check("checklist gone", n(`SELECT COUNT(*) AS n FROM application_requirements WHERE application_id = 'app-1'`) === 0);
check("snapshots gone", n(`SELECT COUNT(*) AS n FROM submission_snapshots WHERE application_id = 'app-1'`) === 0);
check("files gone", n(`SELECT COUNT(*) AS n FROM files WHERE owner_id = 'app-1'`) === 0);
check("the call it came from stays", n(`SELECT COUNT(*) AS n FROM opportunities WHERE id = 'opp-app-1'`) === 1);
check("open clash dropped", n(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE row_id LIKE 'app-1%'`) === 0);
check("other application untouched", n(`SELECT COUNT(*) AS n FROM application_requirements WHERE application_id = 'app-2'`) === 2);
check("unknown id is a no-op", deleteApplication("nope") === false);

const tomb = (id: string) => n(`SELECT COUNT(*) AS n FROM sync_tombstones WHERE table_name = 'applications' AND row_id = ?`, id);
check("leaves a sync tombstone", tomb("app-1") === 1);
check("and one per checklist item", n(`SELECT COUNT(*) AS n FROM sync_tombstones WHERE table_name = 'application_requirements' AND row_id LIKE 'app-1-%'`) === 2);

deleteApplication("sample-app-3");
const sent = buildSnapshot().tombstones.map((t) => t.id);
check("tombstone travels", sent.includes("app-1"));
check("sample deletions never travel", !sent.some((id) => id.startsWith("sample-")));

closeDb();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
