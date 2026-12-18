import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "node:path";

import { dbPath, ensureDataDirs } from "./paths";
import * as schema from "./schema";
import { ensureSeedData } from "./seed";
import { ensureSearchIndex } from "./search-index";
import { ensureSyncTriggers } from "../sync/triggers";

export type DB = BetterSQLite3Database<typeof schema>;

type Connection = {
  db: DB;
  sqlite: Database.Database;
};

// Next's dev server reloads modules; keep one connection across reloads so we
// never open two handles to the same SQLite file.
const globalForDb = globalThis as unknown as { __totalSubmissionDb?: Connection };

function open(): Connection {
  ensureDataDirs();

  const sqlite = new Database(dbPath());
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");

  const db = drizzle(sqlite, { schema });

  const migrationsFolder = path.resolve(process.cwd(), "drizzle");
  try {
    migrate(db, { migrationsFolder });
  } catch (error) {
    console.error("[db] migration failed", error);
    throw error;
  }

  ensureSearchIndex(sqlite);
  ensureSubjectConstraints(sqlite);
  ensureSyncTriggers(sqlite);
  ensureSeedData(db);
  return { db, sqlite };
}

/**
 * Invariants SQLite can enforce without rebuilding a table.
 *
 * An application must point at exactly one subject — a funding opportunity or a
 * job advert. A CHECK constraint would be the usual answer, but SQLite can only
 * add one by recreating the table, and two other tables reference applications.
 * Triggers give the same guarantee with no rebuild.
 */
function ensureSubjectConstraints(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE TRIGGER IF NOT EXISTS applications_subject_insert
    BEFORE INSERT ON applications
    WHEN (NEW.opportunity_id IS NULL AND NEW.job_id IS NULL)
      OR (NEW.opportunity_id IS NOT NULL AND NEW.job_id IS NOT NULL)
    BEGIN
      SELECT RAISE(ABORT, 'application must reference exactly one of opportunity_id or job_id');
    END;
  `);

  sqlite.exec(`
    CREATE TRIGGER IF NOT EXISTS applications_subject_update
    BEFORE UPDATE ON applications
    WHEN (NEW.opportunity_id IS NULL AND NEW.job_id IS NULL)
      OR (NEW.opportunity_id IS NOT NULL AND NEW.job_id IS NOT NULL)
    BEGIN
      SELECT RAISE(ABORT, 'application must reference exactly one of opportunity_id or job_id');
    END;
  `);
}

export function getDb(): DB {
  if (!globalForDb.__totalSubmissionDb) {
    globalForDb.__totalSubmissionDb = open();
  }
  return globalForDb.__totalSubmissionDb.db;
}

export function getSqlite(): Database.Database {
  if (!globalForDb.__totalSubmissionDb) {
    globalForDb.__totalSubmissionDb = open();
  }
  return globalForDb.__totalSubmissionDb.sqlite;
}

/** Closes the handle — used by scripts so the process can exit cleanly. */
export function closeDb(): void {
  if (globalForDb.__totalSubmissionDb) {
    globalForDb.__totalSubmissionDb.sqlite.close();
    globalForDb.__totalSubmissionDb = undefined;
  }
}

export { schema };
