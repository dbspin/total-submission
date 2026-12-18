/**
 * Runs every enabled job board and stores what it finds.
 *
 *   npx tsx scripts/jobs.ts
 *   npx tsx scripts/jobs.ts --force
 */
import { closeDb } from "../src/server/db";
import { rescoreAllJobs } from "../src/server/jobs/match";
import { refreshAllJobBoards } from "../src/server/jobs/run";

const force = process.argv.includes("--force");
const started = Date.now();

const results = await refreshAllJobBoards({ force });

console.table(
  results.map((result) => ({
    board: result.name.slice(0, 32),
    status: result.status,
    found: result.found,
    new: result.created,
    updated: result.updated,
    dupes: result.duplicates,
    ms: result.durationMs,
    error: result.error?.slice(0, 40) ?? "",
  })),
);

const total = results.reduce(
  (acc, result) => ({
    created: acc.created + result.created,
    found: acc.found + result.found,
    failed: acc.found >= 0 && result.status === "error" ? acc.failed + 1 : acc.failed,
  }),
  { created: 0, found: 0, failed: 0 },
);

console.log(
  `${results.length} boards · ${total.found} postings · ${total.created} new · ${total.failed} failed · ${Date.now() - started}ms`,
);

// Settings may have changed since the last run; re-rank everything.
const rescored = rescoreAllJobs();
console.log(
  `scored ${rescored.scored} postings · ${rescored.matched} above the match threshold · ${rescored.changed} updated`,
);

closeDb();
