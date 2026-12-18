import { existsSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";

import { getDb, getSqlite } from "../db";
import { backupsDir, ensureDataDirs } from "../db/paths";

/**
 * Nightly `VACUUM INTO` snapshot.
 *
 * Years of application history should never depend on one SQLite file staying
 * intact. Snapshots are timestamped so several can exist per day (VACUUM INTO
 * refuses to overwrite), and pruned by age.
 */
export function backupDatabase(now = new Date(), retainDays = 14): string {
  // Make sure migrations and seeding have run before we copy anything.
  getDb();
  ensureDataDirs();

  const iso = now.toISOString();
  const stamp = `${iso.slice(0, 10)}-${iso.slice(11, 16).replace(":", "")}`;
  const target = path.join(backupsDir(), `app-${stamp}.db`);

  if (existsSync(target)) unlinkSync(target);
  getSqlite().exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);

  const cutoff = now.getTime() - retainDays * 86_400_000;
  for (const file of readdirSync(backupsDir())) {
    if (!/^app-\d{4}-\d{2}-\d{2}(-\d{4})?\.db$/.test(file)) continue;
    const full = path.join(backupsDir(), file);
    if (statSync(full).mtimeMs < cutoff) unlinkSync(full);
  }

  return target;
}
