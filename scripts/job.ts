/**
 * Runs one scheduled job immediately.
 *
 *   npx tsx scripts/job.ts deadlines
 *   npx tsx scripts/job.ts sources
 *   npx tsx scripts/job.ts backup
 */
import { closeDb } from "../src/server/db";
import { runJob } from "../src/server/jobs/scheduler";

const name = process.argv[2] ?? "deadlines";
const result = await runJob(name);

console.log(`${name}: ${result.ok ? "ok" : "failed"} — ${result.summary}`);
closeDb();
