/**
 * Load the 2027 festival strategy into the app: festival sources, their calls
 * (as `opportunities` of kind "festival"), which film goes where (`project_links`
 * with a fit score and rationale), a verdict note per film, and one pinned
 * strategy note.
 *
 *   npx tsx scripts/import-festival-strategy.ts --dry
 *   npx tsx scripts/import-festival-strategy.ts
 *   TOTAL_SUBMISSION_DATA_DIR="…/Total Submission/data" npx tsx scripts/import-festival-strategy.ts
 *   npx tsx scripts/import-festival-strategy.ts --file /path/to/festival-strategy.json
 *
 * The manifest is personal data, so it lives in the data folder, never in the repo:
 * by default `<data dir>/imports/festival-strategy.json` (see `dataRoot()`). Other plans
 * use the same shape with `--file`: e.g. residencies set `kind: "residency"` on sources and
 * calls, leave out `links`/`verdicts`, and give the pinned note its own `id`. For the
 * installed app that is ~/Library/Application Support/Total Submission/data/imports.
 *
 * Repeatable: every row has a fixed id, so a re-run updates in place. Sources that
 * already exist keep their own fields. Calls without a published date keep
 * `closes_at` empty and a low confidence ("no speculative deadlines").
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { sql } from "drizzle-orm";

import { closeDb, getDb } from "../src/server/db";
import { dataRoot } from "../src/server/db/paths";
import {
  opportunities,
  projectLinks,
  projects,
  researchNotes,
  sources,
  type Discipline,
  type OpportunityKind,
  type OpportunityStatus,
  type SourceKind,
} from "../src/server/db/schema";
import { dublinDate } from "../src/server/scrapers/dates";

type Manifest = {
  as_of: string;
  strategy_doc: string;
  /** Names the plan in each row's text: "From the <label> of <as_of>". Default "festival strategy". */
  label?: string;
  sources: Array<{
    id: string;
    name: string;
    /** Default "festival". */
    kind?: SourceKind;
    country: string;
    url: string;
    disciplines: Discipline[];
    description: string;
  }>;
  opportunities: Array<{
    id: string;
    source: string;
    /** Default "festival". */
    kind?: OpportunityKind;
    title: string;
    status: OpportunityStatus;
    opens: string | null;
    closes: string | null;
    /** "HH:MM" Dublin time the call closes. Default 23:59. */
    closes_time?: string;
    confidence: number;
    url: string;
    disciplines: Discipline[];
    deadline_note: string;
    summary: string;
    eligibility: string;
  }>;
  links?: Array<{ project: string; opportunity: string; fit: number; rationale: string }>;
  verdicts?: Array<{ project: string; verdict: string; body: string }>;
  /** Pinned note. `id` defaults to "fest-strategy-2027", `tags` to ["festival-strategy"]. */
  general_note: { id?: string; title: string; body: string; tags?: string[] };
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry");
const fileIndex = args.indexOf("--file");
const file = path.resolve(
  fileIndex >= 0 && args[fileIndex + 1]
    ? args[fileIndex + 1]
    : path.join(dataRoot(), "imports", "festival-strategy.json"),
);
const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
const label = manifest.label ?? "festival strategy";

/** FilmFreeway closes at 11:59 pm Pacific, so 23:59 Dublin is the safe side. */
function deadline(iso: string | null, hour = 23, minute = 59): Date | null {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return dublinDate(y, m - 1, d, hour, minute);
}

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const db = getDb();
const byTitle = new Map(
  db
    .select({ id: projects.id, title: projects.title })
    .from(projects)
    .all()
    .map((row) => [normalize(row.title), row]),
);

function resolveProject(title: string): { id: string; title: string } | null {
  const key = normalize(title);
  const exact = byTitle.get(key);
  if (exact) return exact;
  for (const [candidate, row] of byTitle) {
    if (candidate.startsWith(`${key} `) || key.startsWith(`${candidate} `)) return row;
  }
  return null;
}

const missing = new Set<string>();
const report = { sources: 0, opportunities: 0, links: 0, notes: 0 };

try {
  db.transaction((tx) => {
  for (const source of manifest.sources) {
    const result = tx
      .insert(sources)
      .values({
        id: source.id,
        name: source.name,
        kind: source.kind ?? "festival",
        country: source.country,
        url: source.url,
        disciplines: source.disciplines,
        description: source.description,
      })
      .onConflictDoNothing()
      .run();
    report.sources += result.changes;
  }

  for (const item of manifest.opportunities) {
    const values = {
      sourceId: item.source,
      title: item.title,
      kind: item.kind ?? ("festival" as const),
      disciplines: item.disciplines,
      summary: item.summary,
      descriptionMd: `${item.summary}\n\n**Deadlines:** ${item.deadline_note}\n\nFrom the ${label} of ${manifest.as_of}: ${manifest.strategy_doc}`,
      eligibilityMd: item.eligibility,
      url: item.url,
      status: item.status,
      opensAt: deadline(item.opens, 9, 0),
      closesAt: item.closes_time
        ? deadline(item.closes, ...(item.closes_time.split(":").map(Number) as [number, number]))
        : deadline(item.closes),
      deadlineNote: item.deadline_note,
      confidence: item.confidence,
      lastSeenAt: new Date(),
      archived: false,
      updatedAt: new Date(),
    };
    tx.insert(opportunities)
      .values({ id: item.id, ...values })
      .onConflictDoUpdate({ target: opportunities.id, set: values })
      .run();
    report.opportunities += 1;
  }

  for (const link of manifest.links ?? []) {
    const project = resolveProject(link.project);
    if (!project) {
      missing.add(link.project);
      continue;
    }
    tx.insert(projectLinks)
      .values({
        id: `fest-link-${project.id}-${link.opportunity}`,
        projectId: project.id,
        opportunityId: link.opportunity,
        fitScore: link.fit,
        rationale: link.rationale,
      })
      .onConflictDoUpdate({
        target: [projectLinks.projectId, projectLinks.opportunityId],
        set: { fitScore: link.fit, rationale: link.rationale, dismissed: false },
      })
      .run();
    report.links += 1;
  }

  for (const verdict of manifest.verdicts ?? []) {
    const project = resolveProject(verdict.project);
    if (!project) {
      missing.add(verdict.project);
      continue;
    }
    const values = {
      title: `Festival plan: ${verdict.verdict}`,
      bodyMd: `${verdict.body}\n\nFrom the ${label} of ${manifest.as_of}: ${manifest.strategy_doc}`,
      projectId: project.id,
      tags: ["festival-strategy"],
      updatedAt: new Date(),
    };
    tx.insert(researchNotes)
      .values({ id: `fest-verdict-${project.id}`, ...values })
      .onConflictDoUpdate({ target: researchNotes.id, set: values })
      .run();
    report.notes += 1;
  }

  const general = {
    title: manifest.general_note.title,
    bodyMd: manifest.general_note.body,
    tags: manifest.general_note.tags ?? ["festival-strategy"],
    pinned: true,
    updatedAt: new Date(),
  };
  tx.insert(researchNotes)
    .values({ id: manifest.general_note.id ?? "fest-strategy-2027", ...general })
    .onConflictDoUpdate({ target: researchNotes.id, set: general })
    .run();
  report.notes += 1;

  if (dryRun) {
    // Roll back by throwing a sentinel the outer catch recognises.
    throw new Error("__dry_run__");
  }
});
} catch (error) {
  if (!(error instanceof Error && error.message === "__dry_run__")) {
    closeDb();
    throw error;
  }
}

console.log(
  `${dryRun ? "[dry run, rolled back] " : ""}sources added ${report.sources}, calls ${report.opportunities}, film links ${report.links}, notes ${report.notes}`,
);
if (missing.size > 0) {
  console.log(`No project found for: ${[...missing].join("; ")}`);
}
const linked = db.get<{ n: number }>(sql`select count(*) as n from project_links where id like 'fest-link-%'`);
console.log(`Festival links now in the database: ${linked?.n ?? 0}`);
closeDb();
