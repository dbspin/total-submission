import type Database from "better-sqlite3";

/** Tables whose rows travel between computers. Order matters: parents first. */
export const SYNCED_TABLES = [
  "projects",
  "applications",
  "project_submissions",
  "research_notes",
  "answer_bank",
  // Files before checklist rows, so a checklist row's attachment exists when it arrives.
  "files",
  "application_requirements",
] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

const NOW_MS = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";

/**
 * Triggers sync relies on, created on every boot (idempotent).
 *
 * 1. `updated_at` moves on every edit, whoever wrote it. Most write paths
 *    already set it; checklist rows never did. The trigger only fires when a
 *    write left `updated_at` untouched, so sync can write a remote row's own
 *    time without it being replaced by "now".
 * 2. Deleting a row leaves a tombstone, so the deletion reaches the other
 *    computers. Cascade deletes fire these triggers too.
 */
export function ensureSyncTriggers(sqlite: Database.Database): void {
  for (const table of SYNCED_TABLES) {
    sqlite.exec(`
      CREATE TRIGGER IF NOT EXISTS ${table}_sync_touch
      AFTER UPDATE ON ${table}
      WHEN NEW.updated_at IS OLD.updated_at
      BEGIN
        UPDATE ${table} SET updated_at = ${NOW_MS} WHERE id = NEW.id;
      END;
    `);

    sqlite.exec(`
      CREATE TRIGGER IF NOT EXISTS ${table}_sync_tombstone
      AFTER DELETE ON ${table}
      BEGIN
        INSERT OR REPLACE INTO sync_tombstones (table_name, row_id, deleted_at)
        VALUES ('${table}', OLD.id, ${NOW_MS});
      END;
    `);
  }

  // Checklist rows are created without an edit time (the column defaults to 0).
  sqlite.exec(`
    CREATE TRIGGER IF NOT EXISTS application_requirements_sync_created
    AFTER INSERT ON application_requirements
    WHEN NEW.updated_at = 0
    BEGIN
      UPDATE application_requirements SET updated_at = ${NOW_MS} WHERE id = NEW.id;
    END;
  `);
}
