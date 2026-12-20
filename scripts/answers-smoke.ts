/**
 * Smoke test for the answer bank and pack export.
 *
 *   npx tsx scripts/answers-smoke.ts          # create, verify, clean up
 *   npx tsx scripts/answers-smoke.ts --keep   # leave the application for curl checks
 */
import { eq } from "drizzle-orm";

import { createApplicationFromJob, takeSnapshot } from "../src/server/applications/service";
import { deleteAnswer, getAnswer, listAnswers, saveAnswer } from "../src/server/applications/answers";
import { closeDb, getDb } from "../src/server/db";
import { applications, jobs } from "../src/server/db/schema";
import { BANK_OWNER_ID, copyFileTo, deleteFile, listFiles, saveBytes } from "../src/server/projects/service";

const keep = process.argv.includes("--keep");

const answerId = saveAnswer({
  label: "Short bio — smoke test",
  bodyMd: "A writer and director working between film and literature. ".repeat(8),
  variant: "bio",
  wordLimit: 100,
  language: "en",
});

const stored = getAnswer(answerId);
const all = listAnswers();
console.log("answer saved:", stored?.label, "| variant:", stored?.variant, "| words:", all[0]?.words);

if (!stored) throw new Error("answer not saved");
if (all.length === 0) throw new Error("answer not listed");

const job = getDb().select().from(jobs).limit(1).get();
if (!job) {
  console.error("No jobs stored — run `npm run jobs` first.");
  process.exit(1);
}

const applicationId = createApplicationFromJob(job.id);
if (!applicationId) throw new Error("could not create application");

saveBytes("application", applicationId, "CV.pdf", "application/pdf", Buffer.from("%PDF-1.4 smoke test"));
const bankDoc = copyFileTo(listFiles("application", applicationId)[0].id, "bank", BANK_OWNER_ID);
if (!bankDoc || listFiles("bank", BANK_OWNER_ID).length < 1) throw new Error("bank copy failed");
const reused = copyFileTo(bankDoc, "application", applicationId);
if (!reused || listFiles("application", applicationId).length !== 2) throw new Error("re-use failed");
deleteFile(bankDoc);
const hash = takeSnapshot(applicationId, "m3 smoke");

console.log("application:", applicationId);
console.log("snapshot:", hash?.slice(0, 16), "| files:", listFiles("application", applicationId).length);

if (keep) {
  console.log(`\nkept — curl http://localhost:4317/api/applications/${applicationId}/pack`);
} else {
  deleteAnswer(answerId);
  for (const file of listFiles("application", applicationId)) deleteFile(file.id);
  getDb().delete(applications).where(eq(applications.id, applicationId)).run();
  console.log("\ncleaned up");
}

closeDb();
