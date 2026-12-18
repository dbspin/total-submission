/**
 * Applies Drizzle migrations to the local database.
 *
 *   npx tsx scripts/migrate.ts          # apply pending migrations
 *   npx tsx scripts/migrate.ts --fresh  # delete the db first (asks nothing — dev only)
 */
import { rmSync } from "node:fs";

import { closeDb, getDb } from "../src/server/db";
import { dbPath, ensureDataDirs } from "../src/server/db/paths";

const fresh = process.argv.includes("--fresh");

if (fresh) {
  const target = dbPath();
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${target}${suffix}`, { force: true });
  }
  console.log(`removed ${target}`);
}

ensureDataDirs();

// Opening the connection runs the pending migrations.
getDb();
console.log(`migrations applied → ${dbPath()}`);

closeDb();
