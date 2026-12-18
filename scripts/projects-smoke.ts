/**
 * Smoke test for projects, file versioning and files in snapshots.
 *
 *   npx tsx scripts/projects-smoke.ts          # create, verify, clean up
 *   npx tsx scripts/projects-smoke.ts --keep   # leave everything in place
 */
import { eq } from "drizzle-orm";

import { createApplicationFromJob, takeSnapshot } from "../src/server/applications/service";
import { closeDb, getDb } from "../src/server/db";
import { applications, files, jobs, projects, submissionSnapshots } from "../src/server/db/schema";
import {
  createProject,
  deleteFile,
  listFiles,
  saveBytes,
  suggestOpportunitiesForProject,
} from "../src/server/projects/service";

const keep = process.argv.includes("--keep");
const db = getDb();

/* 1. Project + file versioning ------------------------------------- */

const projectId = createProject({
  title: "Smoke test feature",
  format: "feature",
  stage: "development",
  logline: "A test that proves the plumbing works.",
});

saveBytes("project", projectId, "Treatment.pdf", "application/pdf", Buffer.from("version one"));
saveBytes("project", projectId, "Treatment.pdf", "application/pdf", Buffer.from("version two"));

const projectFiles = listFiles("project", projectId);
const versions = projectFiles.map((file) => file.version).sort();

console.log("project:", projectId);
console.log("files:", projectFiles.map((file) => `${file.title} v${file.version}`).join(", "));
console.log(
  "suggestions:",
  suggestOpportunitiesForProject(projectId, 3)
    .map((suggestion) => suggestion.title)
    .join(" | ") || "none",
);

if (versions.join(",") !== "1,2") throw new Error(`expected versions 1,2 — got ${versions.join(",")}`);
if (!projectFiles.every((file) => (file.sha256 ?? "").length === 64)) {
  throw new Error("files missing sha256");
}

/* 2. Files on an application reach the snapshot --------------------- */

let applicationId: string | null = null;
const job = db.select().from(jobs).limit(1).get();
if (job) {
  applicationId = createApplicationFromJob(job.id);
  if (applicationId) {
    saveBytes("application", applicationId, "CV.pdf", "application/pdf", Buffer.from("cv bytes"));
    const hash = takeSnapshot(applicationId, "smoke test");
    const snapshot = db
      .select()
      .from(submissionSnapshots)
      .where(eq(submissionSnapshots.applicationId, applicationId))
      .get();
    const manifest = JSON.parse(snapshot?.manifestJson ?? "{}");

    console.log(`application snapshot: ${hash?.slice(0, 12)}… | files in manifest: ${manifest.files?.length}`);
    if (manifest.files?.length !== 1) throw new Error("attached file missing from manifest");
  }
}

/* 3. Clean up ------------------------------------------------------ */

if (keep) {
  console.log(`\nkept project at /projects/${projectId}`);
} else {
  if (applicationId) {
    for (const file of listFiles("application", applicationId)) deleteFile(file.id);
    db.delete(applications).where(eq(applications.id, applicationId)).run();
  }
  for (const file of listFiles("project", projectId)) deleteFile(file.id);
  db.delete(projects).where(eq(projects.id, projectId)).run();
  console.log("\ncleaned up");
}

void files;
closeDb();
