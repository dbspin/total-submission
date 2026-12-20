/**
 * Smoke test for the application layer.
 *
 *   npx tsx scripts/applications-smoke.ts          # create, verify, delete
 *   npx tsx scripts/applications-smoke.ts --keep   # leave the job application in place
 */
import { eq } from "drizzle-orm";

import {
  applicationProgress,
  createApplicationFromJob,
  applicationDeletionImpact,
  createApplicationFromOpportunity,
  deleteApplication,
  takeSnapshot,
} from "../src/server/applications/service";
import { closeDb, getDb } from "../src/server/db";
import {
  applicationRequirements,
  applications,
  jobs,
  opportunities,
  submissionSnapshots,
} from "../src/server/db/schema";
import { sweepApplications } from "../src/server/jobs/deadline-sweep";

const keep = process.argv.includes("--keep");
const db = getDb();
const created: string[] = [];

function verify(applicationId: string, expected: number) {
  const application = db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get();
  const requirements = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, applicationId))
    .all();

  const hash = takeSnapshot(applicationId, "smoke test");
  const snapshot = db
    .select()
    .from(submissionSnapshots)
    .where(eq(submissionSnapshots.applicationId, applicationId))
    .get();
  const manifest = JSON.parse(snapshot?.manifestJson ?? "{}");

  console.log(`\n${application?.subjectKind.toUpperCase()} -> ${application?.title}`);
  console.log(`  template: ${application?.templateKey} | org: ${application?.organisation}`);
  console.log(`  checklist: ${requirements.map((row) => row.label).join(" / ")}`);
  console.log(`  progress: ${JSON.stringify(applicationProgress(applicationId))}`);
  console.log(
    `  snapshot: ${hash?.slice(0, 16)}... | manifest v${manifest.version} | ${manifest.requirements?.length} items`,
  );
  console.log(`  due: ${application?.nextActionAt?.toISOString().slice(0, 10) ?? "none"}`);

  if (!hash || hash.length !== 64) throw new Error("snapshot hash looks wrong");
  if (requirements.length !== expected) {
    throw new Error(`expected ${expected} requirements, got ${requirements.length}`);
  }
  if (manifest.requirements?.length !== requirements.length) {
    throw new Error("manifest does not match the checklist");
  }
}

// Use a stored teaching job if there is one; otherwise make one for this run.
const storedJob = db.select().from(jobs).where(eq(jobs.categoryKey, "teaching")).get();
const madeUp = {
  id: crypto.randomUUID(),
  fingerprint: `smoke-${crypto.randomUUID()}`,
  sourceId: "artsjobs-uk",
  title: "Lecturer in Screenwriting",
  employer: "Example College",
  url: "https://example.org/job",
  categoryKey: "teaching",
};
if (!storedJob) db.insert(jobs).values(madeUp).run();
const teachingJob = storedJob ?? madeUp;

const jobApplicationId = createApplicationFromJob(teachingJob.id);
if (!jobApplicationId) throw new Error("could not create from job");
created.push(jobApplicationId);
verify(jobApplicationId, 6);

const artsOpportunity = db
  .select()
  .from(opportunities)
  .where(eq(opportunities.sourceId, "arts-council-ie"))
  .get();
if (artsOpportunity) {
  const id = createApplicationFromOpportunity(artsOpportunity.id);
  if (!id) throw new Error("could not create from opportunity");
  created.push(id);
  verify(id, 5);
}

console.log("\nsweep:", sweepApplications());

{
  const id = created[created.length - 1];
  if (id) {
    const impact = applicationDeletionImpact(id);
    const deleted = deleteApplication(id);
    const gone = !db.select().from(applications).where(eq(applications.id, id)).get();
    const orphans = db.select().from(applicationRequirements).where(eq(applicationRequirements.applicationId, id)).all().length;
    console.log(`delete: impact ${impact.checklist} checklist items; removed=${deleted} gone=${gone} orphans=${orphans}`);
    if (!deleted || !gone || orphans !== 0 || deleteApplication(id)) throw new Error("deleteApplication did not clean up");
    created.pop();
  }
}

if (keep) {
  console.log(`\nkept ${created.length} applications; first at /apply/${created[0]}`);
} else {
  for (const id of created) {
    db.delete(applications).where(eq(applications.id, id)).run();
  }
  if (!storedJob) db.delete(jobs).where(eq(jobs.id, madeUp.id)).run();
  console.log(`\ncleaned up ${created.length} applications`);
}

closeDb();
