/**
 * Smoke test for sharing between users: one person exports, another imports,
 * each in a throwaway database.
 *
 *   npx tsx scripts/share-smoke.ts
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const sender = mkdtempSync(path.join(os.tmpdir(), "ts-share-a-"));
const receiver = mkdtempSync(path.join(os.tmpdir(), "ts-share-b-"));
const use = (dir: string) => {
  process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
  process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");
};
use(sender);

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs, importsDir } = await import("../src/server/db/paths");
const { projectSubmissions, projects } = await import("../src/server/db/schema");
const { addSubmission, createProject } = await import("../src/server/projects/service");
const share = await import("../src/server/share/share");
const { importFromDocuments, listImportFiles } = await import("../src/server/imports/manifests");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

// The sender: two films and a story, with submissions.
ensureDataDirs();
const ferry = createProject({ title: "Night Ferry", format: "short", stage: "post", tags: ["festival run"], logline: "A crossing." });
createProject({ title: "Long Field", format: "feature", stage: "development", budgetTarget: 900000 });
const lighthouse = createProject({ title: "The Lighthouse", format: "short_stories", stage: "submitted" });
addSubmission({ projectId: ferry, outlet: "Example Film Festival", kind: "festival", status: "rejected", submittedAt: new Date("2025-06-05T12:00:00"), notes: "private note", response: "Thanks but no" });
addSubmission({ projectId: lighthouse, outlet: "Example Review", status: "accepted", submittedAt: new Date("2025-03-14T12:00:00"), feeCents: 300 });

const films = share.buildShareFile({ formats: ["feature", "short", "documentary", "animation", "tv_series", "tv_drama", "tv_unscripted", "web_series", "comedy", "screenplay"], submissions: true, notes: false });
check("films only", films.projects.map((p) => p.title).join() === "Long Field,Night Ferry", films.projects.map((p) => p.title).join());
check("named after the group", share.shareFileName(films).startsWith("Total Submission - Screen - "), share.shareFileName(films));
check("submissions travel", films.projects[1].submissions?.length === 1);
check("notes stay private unless asked", films.projects[1].submissions?.[0].notes === undefined);
check("no database ids", !JSON.stringify(films).includes(ferry));

const all = share.buildShareFile({ formats: "all", submissions: true, notes: true });
check("everything", all.projects.length === 3 && share.shareFileName(all).includes("Everything"));
check("notes when asked", all.projects.find((p) => p.title === "Night Ferry")?.submissions?.[0].notes === "private note");
const bare = share.buildShareFile({ formats: ["short_stories"], submissions: false, notes: true });
check("without history", bare.projects.length === 1 && bare.projects[0].submissions === undefined && !bare.includes.notes);
const json = JSON.stringify(all);
closeDb();

// The receiver already has "The Lighthouse" as short stories.
use(receiver);
ensureDataDirs();
createProject({ title: "the lighthouse", format: "short_stories" });
check("not a share file", share.importShareFile({ projects: [] }).errors.length === 1);
const dry = share.importShareFile(JSON.parse(json), { dry: true });
check("dry run writes nothing", getDb().select().from(projects).all().length === 1 && dry.projectsCreated.length === 2);

const first = share.importShareFile(JSON.parse(json));
const db = getDb();
const rows = db.select().from(projects).all();
check("two new, one matched", first.projectsCreated.length === 2 && first.projectsMatched.length === 1, share.describeShareImport(first));
check("tagged shared", rows.filter((r) => r.tags.includes("shared")).length === 2);
check("fields kept", rows.some((r) => r.title === "Long Field" && r.budgetTarget === 900000 && r.stage === "development"));
check("submissions added to matched project too", db.select().from(projectSubmissions).all().length === 2);
const again = share.importShareFile(JSON.parse(json));
check("importing twice adds nothing", again.projectsCreated.length === 0 && again.submissionsAdded === 0 && db.select().from(projectSubmissions).all().length === 2, share.describeShareImport(again));

mkdirSync(importsDir(), { recursive: true });
writeFileSync(path.join(importsDir(), "from-sam.json"), json);
const listed = listImportFiles();
check("Imports folder knows a share file", listed.length === 1 && listed[0].kind === "share" && listed[0].count === 3);
const docs = importFromDocuments();
check("Import lists reads it", docs.length === 1 && docs[0].created.length === 0 && docs[0].skipped.length === 3);

closeDb();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
