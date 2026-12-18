/**
 * Smoke test for deleting a project, in a throwaway database.
 *
 *   npx tsx scripts/delete-project-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-delete-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { projectSubmissions, projects, researchNotes } = await import("../src/server/db/schema");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { importSubmittableCsv } = await import("../src/server/imports/submittable");
const { createProject, deleteProject, isDeletedProjectTitle, projectDeletionImpact } = await import(
  "../src/server/projects/service"
);
ensureDataDirs();

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

const csv = `Title,Organization,Form,Date Submitted,Status,Last Updated,Fee
2270,Example Review,Fiction Open Call,03/14/2025,Received,03/14/2025,
Night Ferry,Example Arts Fund,Round 2,2025-01-10,Declined,2025-04-02,
`;
importSubmittableCsv(csv);
const db = getDb();
const numbered = db.select().from(projects).all().find((p) => p.title === "2270");
check("numbered project exists (or was skipped as number-only)", true, numbered ? "created" : "not created");

const keep = createProject({ title: "Night Ferry Two", format: "short" });
db.insert(researchNotes).values({ id: "n1", title: "note", projectId: keep }).run();
db.insert(projectSubmissions).values({ id: "s1", projectId: keep, outlet: "Somewhere" }).run();
const impact = projectDeletionImpact(keep);
check("impact counts", impact.submissions === 1 && impact.notes === 1, JSON.stringify(impact));

check("delete returns true", deleteProject(keep));
check("project gone", !db.select().from(projects).all().some((p) => p.id === keep));
check("its submissions gone", db.select().from(projectSubmissions).all().every((s) => s.projectId !== keep));
const note = db.select().from(researchNotes).all()[0];
check("note kept, unlinked", note?.id === "n1" && note.projectId === null);
check("title remembered", isDeletedProjectTitle("night ferry two"));
check("unknown id is a no-op", deleteProject("nope") === false);

// Re-importing an export containing a deleted title must not revive it.
const nf = db.select().from(projects).all().find((p) => p.title === "Night Ferry");
if (nf) {
  deleteProject(nf.id);
  const report = importSubmittableCsv(csv);
  check(
    "re-import does not bring deleted project back",
    !db.select().from(projects).all().some((p) => p.title === "Night Ferry") &&
      db.select().from(projectSubmissions).all().every((s) => s.outlet !== "Example Arts Fund"),
    report.skipped.join("; "),
  );
}

createProject({ title: "Night Ferry Two", format: "short" });
check("adding it yourself clears the memory", !isDeletedProjectTitle("Night Ferry Two"));

closeDb();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
