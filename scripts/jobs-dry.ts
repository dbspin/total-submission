/**
 * Dry-run a job board against the live site without touching the database.
 *
 *   npx tsx scripts/jobs-dry.ts iftn_jobs
 *   npx tsx scripts/jobs-dry.ts artsjobs --max 12
 */
import { SEED_JOB_BOARDS } from "../src/server/db/seed-data";
import { getJobBoardAdapter, JOB_BOARD_KEYS } from "../src/server/jobs/registry";

const key = process.argv[2] ?? "iftn_jobs";
const maxArg = process.argv.indexOf("--max");
const max = maxArg > -1 ? Number(process.argv[maxArg + 1]) : 15;

const adapter = getJobBoardAdapter(key);
if (!adapter) {
  console.error(`No job board adapter "${key}". Available: ${JOB_BOARD_KEYS.join(", ")}`);
  process.exit(1);
}

const seed = SEED_JOB_BOARDS.find((board) => board.adapterKey === key);
const config = { ...(adapter.defaultConfig ?? {}), ...(seed?.config ?? {}) };

const started = Date.now();
const first = await adapter.fetch({}, config);
console.log(
  `${adapter.label}: ${first.body.length} bytes via ${adapter.transport}, notModified=${first.notModified}`,
);

let jobs = adapter.parse(first.body, { url: seed?.url ?? "", config });

// Walk additional listing pages where the board supports them.
const pages = adapter.pages ?? 1;
for (let page = 2; page <= pages; page += 1) {
  if (!adapter.fetchPage) break;
  try {
    const next = await adapter.fetchPage({}, page);
    const extra = adapter.parse(next.body, { url: seed?.url ?? "", config });
    jobs = [...jobs, ...extra];
  } catch (error) {
    console.warn(`page ${page} failed: ${(error as Error).message}`);
  }
}

// Collapse duplicates across pages.
const byUrl = new Map(jobs.map((job) => [job.url, job]));
jobs = [...byUrl.values()];

console.log(
  `${jobs.length} postings parsed in ${Date.now() - started}ms (config: ${JSON.stringify(config)})\n`,
);

const formatDate = (value: Date | null | undefined) =>
  value ? value.toISOString().slice(0, 10) : "—";

console.table(
  jobs
    .slice(0, max)
    .map((job) => ({
      title: job.title.slice(0, 40),
      employer: (job.employer ?? "—").slice(0, 22),
      where: (job.city ?? job.region ?? "—").slice(0, 16),
      country: job.country,
      remote: job.remote ? "yes" : "",
      salary: (job.salaryText ?? "").slice(0, 18),
      closes: job.expiresAt ? job.expiresAt.toISOString().slice(0, 10) : "—",
      posted: job.postedAt ? job.postedAt.toISOString().slice(0, 10) : "—",
    })),
);

const byCountry = jobs.reduce<Record<string, number>>((acc, job) => {
  acc[job.country] = (acc[job.country] ?? 0) + 1;
  return acc;
}, {});

console.log("countries:", byCountry);
console.log(
  "with closing date:",
  jobs.filter((job) => job.expiresAt).length,
  "· with salary:",
  jobs.filter((job) => job.salaryMin).length,
  "· remote:",
  jobs.filter((job) => job.remote).length,
);
