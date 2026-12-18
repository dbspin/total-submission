/**
 * Runs every connected source and reports what changed.
 *
 *   npx tsx scripts/scrape.ts                 # conditional GET, desktop alerts on
 *   npx tsx scripts/scrape.ts --force --quiet  # full refetch, no notifications
 */
import { closeDb } from "../src/server/db";
import { refreshAllSources } from "../src/server/scrapers/run";

const force = process.argv.includes("--force");
const quiet = process.argv.includes("--quiet");

const started = Date.now();
const results = await refreshAllSources({ force, quiet });

console.table(
  results.map((result) => ({
    source: result.name.slice(0, 34),
    status: result.status,
    found: result.found,
    new: result.created,
    changed: result.updated,
    ms: result.durationMs,
    error: result.error?.slice(0, 40) ?? "",
  })),
);

console.log(
  `${results.length} sources · ${results.reduce((sum, r) => sum + r.created, 0)} new · ${results.reduce(
    (sum, r) => sum + r.updated,
    0,
  )} changed · ${Date.now() - started}ms`,
);

closeDb();
