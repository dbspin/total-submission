/**
 * Seeds the starter source directory and default settings.
 * Idempotent: safe to run on every deploy.
 */
import { eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/server/db";
import { settings, sources } from "../src/server/db/schema";
import { DEFAULT_SETTINGS, buildSeedRows } from "../src/server/db/seed-data";

const db = getDb();

const rows = buildSeedRows();
let inserted = 0;

for (const row of rows) {
  const existing = db.select({ id: sources.id }).from(sources).where(eq(sources.id, row.id)).get();
  if (existing) continue;
  db.insert(sources).values(row).run();
  inserted += 1;
}

await Promise.all(
  Object.entries(DEFAULT_SETTINGS).map(async ([key, value]) => {
    const existing = db.select({ key: settings.key }).from(settings).where(eq(settings.key, key)).get();
    if (existing) return;
    db.insert(settings).values({ key, value }).run();
  }),
);

console.log(`sources: ${inserted} added, ${rows.length - inserted} already present`);
console.log(`settings: ${Object.keys(DEFAULT_SETTINGS).length} defaults ensured`);

closeDb();
