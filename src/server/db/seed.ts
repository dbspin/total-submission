import { and, count, eq } from "drizzle-orm";

import type { DB } from "./index";
import { seedTemplates } from "../applications/templates";
import { opportunities, settings, sources } from "./schema";
import { syncPlaceSources } from "../places/store";
import { DEFAULT_SETTINGS, SEED_FILM_FUNDING, SEED_OPPORTUNITIES, buildSeedRows } from "./seed-data";

/** Bumped when the job-settings shape changes; see the migration below. */
const JOB_SETTINGS_VERSION = "2";

/**
 * True when `jobs.categories` still holds a full copy of the built-in
 * categories (the old shape) rather than overrides. Old rows carry a `label`.
 */
function hasLegacyCategoryShape(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = JSON.parse(value) as Array<Record<string, unknown>>;
    return Array.isArray(parsed) && parsed.some((entry) => typeof entry?.label === "string");
  } catch {
    return false;
  }
}

/**
 * Built-in sources whose shipped details changed. Seeding never overwrites a
 * row, so an existing install is corrected here, and only while the row still
 * has the address it shipped with.
 */
const MOVED_SOURCES = [
  { id: "coimisiun-na-mean", from: "https://www.cnam.ie/" },
  { id: "offaly-arts", from: "https://www.offaly.ie/" },
  { id: "creative-heartlands", from: "https://www.sligo.ie/" },
  { id: "engine-shorts", from: "https://www.limerick.ie/" },
  { id: "deasceal", from: "https://www.corkcoco.ie/" },
  { id: "dlr-arts", from: "https://www.dlrcoco.ie/" },
  { id: "south-dublin-arts", from: "https://www.sdcc.ie/" },
  { id: "tg4", from: "https://www.tg4.ie/" },
  { id: "wexford-arts", from: "https://www.wexford.ie/" },
];

function updateMovedSources(db: DB): void {
  for (const { id, from } of MOVED_SOURCES) {
    const next = buildSeedRows().find((row) => row.id === id);
    if (!next) continue;
    db.update(sources)
      .set({ url: next.url, disciplines: next.disciplines, description: next.description })
      .where(and(eq(sources.id, id), eq(sources.url, from)))
      .run();
  }
}

/**
 * First-run seeding, and safe upgrades.
 *
 * Runs inside the server so an installed copy — which has no dev scripts
 * available — comes up with the source directory populated. Rows are inserted
 * with ON CONFLICT DO NOTHING, so adding a new board to the seed data makes it
 * appear on an existing database too.
 */
export function ensureSeedData(db: DB): void {
  const before = db.select({ value: count() }).from(sources).get()?.value ?? 0;

  for (const row of buildSeedRows()) {
    db.insert(sources).values(row).onConflictDoNothing().run();
  }

  updateMovedSources(db);

  // Boards gain new filter keys over time (e.g. Berlin-only, arts-only). Merge
  // new defaults underneath whatever is stored, so an existing install picks
  // them up without overwriting anything already set.
  for (const row of buildSeedRows()) {
    if ((row.kind !== "job_board" && row.kind !== "event_listing") || !row.configJson) continue;
    const stored = db.select().from(sources).where(eq(sources.id, row.id)).get();
    if (!stored) continue;

    const merged = { ...row.configJson, ...(stored.configJson ?? {}) };
    if (JSON.stringify(merged) !== JSON.stringify(stored.configJson ?? {})) {
      db.update(sources).set({ configJson: merged }).where(eq(sources.id, row.id)).run();
    }
  }

  // Hand-checked opportunities (training calls with no scraper behind them).
  // Inserted once by id: a binned or edited row is left alone.
  for (const row of [...SEED_OPPORTUNITIES, ...SEED_FILM_FUNDING]) {
    db.insert(opportunities).values(row).onConflictDoNothing().run();
  }

  // Links from My places (a setting) are kept in step with the sources table.
  syncPlaceSources(db);

  const after = db.select({ value: count() }).from(sources).get()?.value ?? 0;
  if (after > before) {
    console.log(`[db] seeded ${after - before} starter sources`);
  }

  // Migration runs before the defaults are inserted, so it can still see the
  // old stored shape.
  const storedVersion = db
    .select()
    .from(settings)
    .where(eq(settings.key, "jobs.schema_version"))
    .get()?.value;
  const storedCategories = db
    .select()
    .from(settings)
    .where(eq(settings.key, "jobs.categories"))
    .get()?.value;

  if (storedVersion !== JOB_SETTINGS_VERSION || hasLegacyCategoryShape(storedCategories)) {
    // `jobs.categories` used to hold a full copy of the built-in categories,
    // which froze vocabulary fixes behind an old row. It now holds overrides
    // only, so anything still on the old shape is reset.
    db.update(settings).set({ value: "[]" }).where(eq(settings.key, "jobs.categories")).run();
    db.insert(settings)
      .values({ key: "jobs.schema_version", value: JOB_SETTINGS_VERSION })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: JOB_SETTINGS_VERSION, updatedAt: new Date() },
      })
      .run();
    console.log("[db] migrated job category settings to overrides-only");
  }

  turnOffOldNotificationDefault(db);

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    db.insert(settings).values({ key, value }).onConflictDoNothing().run();
  }

  const templates = seedTemplates(db);
  if (templates > 0) {
    console.log(`[db] seeded ${templates} requirement templates`);
  }
}

/**
 * Mac notifications used to be on by default with no switch to change them, so
 * a stored "true" was never anybody's choice. Turned off once; after that the
 * Settings switch is left alone.
 */
function turnOffOldNotificationDefault(db: DB): void {
  const marker = "notifications.defaults_version";
  if (db.select().from(settings).where(eq(settings.key, marker)).get()) return;
  db.update(settings)
    .set({ value: "false", updatedAt: new Date() })
    .where(eq(settings.key, "notifications.desktop"))
    .run();
  db.insert(settings).values({ key: marker, value: "2" }).run();
}
