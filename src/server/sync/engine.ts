import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { getSqlite } from "../db";
import { getSetting, setSetting } from "../settings";
import { SYNCED_TABLES, type SyncedTable } from "./triggers";

/**
 * Sync between computers through a shared folder.
 *
 * There is no server. Each computer writes one file of its own into a folder
 * that something else keeps in step between Macs — iCloud Drive, Dropbox,
 * Syncthing, a network share. Because no two computers ever write the same
 * file, the folder service never has a conflict to resolve. Each sync:
 *
 *   1. reads every other computer's file and merges it into this database,
 *      row by row, newest `updated_at` winning;
 *   2. writes this computer's own file with the merged result.
 *
 * Merging is idempotent, so syncing twice, or in any order, converges.
 *
 * What travels: projects, writing submissions, applications and their
 * checklists — plus a copy of the funding call or job advert each application
 * points at, so the application has a subject on a computer that never scraped
 * it, and the Focus log (what you ticked off, pushed back or skipped), so a
 * "not now" on one Mac holds on the other. Files, research notes, jobs lists
 * and settings stay on each computer.
 */

export const SYNC_FORMAT = "total-submission-sync";
export const SYNC_VERSION = 1;

type Row = Record<string, unknown>;

export type SyncSnapshot = {
  format: typeof SYNC_FORMAT;
  version: number;
  device: { id: string; name: string };
  writtenAt: string;
  tables: Record<SyncedTable, Row[]>;
  subjects: { opportunities: Row[]; jobs: Row[] };
  /** Focus mode history. Append-only, so merging is "add what is missing". Absent in older files. */
  focusLog?: Row[];
  tombstones: Array<{ table: SyncedTable; id: string; deletedAt: number }>;
};

export type MergeCounts = { added: number; updated: number; deleted: number; matched: number };

export type SyncResult = {
  ok: boolean;
  at: string;
  message: string;
  devices: Array<{ id: string; name: string; writtenAt: string; counts?: MergeCounts; error?: string }>;
};

/* ------------------------------------------------------------------ */
/* Identity and folder                                                 */
/* ------------------------------------------------------------------ */

/**
 * This computer's sync id. Regenerated when the host name changes, so a data
 * folder copied to a second Mac does not pose as the first one.
 */
export function deviceIdentity(): { id: string; name: string } {
  const host = os.hostname();
  let id = getSetting("sync.device_id", "");
  if (!id || getSetting("sync.device_host", "") !== host) {
    id = crypto.randomUUID();
    setSetting("sync.device_id", id);
    setSetting("sync.device_host", host);
  }
  const name = getSetting("sync.device_name", "").trim() || host.replace(/\.local$/, "");
  return { id, name };
}

export function syncFolder(): string | null {
  const raw = getSetting("sync.folder", "").trim();
  if (!raw) return null;
  return path.resolve(raw.replace(/^~(?=$|\/)/, os.homedir()));
}

/** Where iCloud Drive lives on a Mac; offered as the default in Settings. */
export function suggestedSyncFolder(): string {
  return path.join(
    os.homedir(),
    "Library/Mobile Documents/com~apple~CloudDocs/Total Submission Sync",
  );
}

const DEVICE_FILE = /^device-([0-9a-f-]{36})\.json$/;
const ICLOUD_PLACEHOLDER = /^\.(device-[0-9a-f-]{36}\.json)\.icloud$/;

function deviceFileName(id: string): string {
  return `device-${id}.json`;
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export function buildSnapshot(): SyncSnapshot {
  const sqlite = getSqlite();
  const device = deviceIdentity();

  const tables = {} as Record<SyncedTable, Row[]>;
  for (const table of SYNCED_TABLES) {
    tables[table] = sqlite.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Row[];
  }

  const opportunities = sqlite
    .prepare(
      `SELECT * FROM opportunities WHERE id IN
         (SELECT opportunity_id FROM applications WHERE opportunity_id IS NOT NULL) ORDER BY id`,
    )
    .all() as Row[];
  const jobs = sqlite
    .prepare(
      `SELECT * FROM jobs WHERE id IN
         (SELECT job_id FROM applications WHERE job_id IS NOT NULL) ORDER BY id`,
    )
    .all() as Row[];

  const focusLog = sqlite.prepare(`SELECT * FROM focus_log ORDER BY id`).all() as Row[];

  const tombstones = (
    sqlite
      .prepare(
        `SELECT table_name, row_id, deleted_at FROM sync_tombstones ORDER BY table_name, row_id`,
      )
      .all() as Array<{ table_name: string; row_id: string; deleted_at: number }>
  )
    .filter((row) => (SYNCED_TABLES as readonly string[]).includes(row.table_name))
    .map((row) => ({
      table: row.table_name as SyncedTable,
      id: row.row_id,
      deletedAt: row.deleted_at,
    }));

  return {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    device,
    writtenAt: new Date().toISOString(),
    tables,
    subjects: { opportunities, jobs },
    focusLog,
    tombstones,
  };
}

/** Hash of the content only, so an unchanged database does not rewrite the file. */
function contentHash(snapshot: SyncSnapshot): string {
  const { tables, subjects, tombstones, device, focusLog } = snapshot;
  return createHash("sha256")
    .update(JSON.stringify({ tables, subjects, focusLog, tombstones, name: device.name }))
    .digest("hex");
}

/* ------------------------------------------------------------------ */
/* Merge                                                               */
/* ------------------------------------------------------------------ */

const norm = (value: unknown): string =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const day = (value: unknown): string =>
  typeof value === "number" ? new Date(value).toISOString().slice(0, 10) : "";

/**
 * How to recognise "the same row" that two computers created separately (for
 * example, the same project list imported on both). Only consulted when the
 * remote id is unknown here; FK columns are already translated to local ids.
 */
const NATURAL_KEY: Record<SyncedTable, (row: Row) => string> = {
  projects: (row) => norm(row.title),
  applications: (row) =>
    [norm(row.title), row.opportunity_id ?? "", row.job_id ?? ""].join("|"),
  project_submissions: (row) =>
    [row.project_id, norm(row.outlet), day(row.submitted_at)].join("|"),
  application_requirements: (row) => [row.application_id, norm(row.label)].join("|"),
};

function columnsOf(table: string): Set<string> {
  const rows = getSqlite().prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(rows.map((row) => row.name));
}

/** Keeps only columns this computer's schema has, so an older app can read a newer file. */
function pick(row: Row, columns: Set<string>): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    if (columns.has(key)) out[key] = value;
  }
  return out;
}

function insertRow(table: string, row: Row): void {
  const keys = Object.keys(row);
  getSqlite()
    .prepare(
      `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(", ")})
       VALUES (${keys.map((k) => `@${k}`).join(", ")})`,
    )
    .run(row);
}

function updateRow(table: string, id: string, row: Row): void {
  const keys = Object.keys(row).filter((key) => key !== "id");
  if (keys.length === 0) return;
  getSqlite()
    .prepare(
      `UPDATE ${table} SET ${keys.map((k) => `"${k}" = @${k}`).join(", ")} WHERE id = @__id`,
    )
    .run({ ...row, __id: id });
}

/**
 * Merges one computer's snapshot into this database, in one transaction.
 * Exported for the smoke test; normal callers use `runSync`.
 */
export function mergeSnapshot(snapshot: SyncSnapshot): MergeCounts {
  const sqlite = getSqlite();
  const counts: MergeCounts = { added: 0, updated: 0, deleted: 0, matched: 0 };

  const run = sqlite.transaction(() => {
    const aliasGet = sqlite.prepare(
      `SELECT local_id FROM sync_aliases WHERE table_name = ? AND remote_id = ?`,
    );
    const aliasSet = sqlite.prepare(
      `INSERT OR REPLACE INTO sync_aliases (table_name, remote_id, local_id) VALUES (?, ?, ?)`,
    );
    const tombGet = sqlite.prepare(
      `SELECT deleted_at FROM sync_tombstones WHERE table_name = ? AND row_id = ?`,
    );
    const tombClear = sqlite.prepare(
      `DELETE FROM sync_tombstones WHERE table_name = ? AND row_id = ?`,
    );

    const exists = (table: string, id: unknown): boolean =>
      typeof id === "string" && !!sqlite.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id);

    /** Remote id → local id, for rows already known here (same id or via an alias). */
    const localIdFor = (table: string, remoteId: unknown): string | null => {
      if (typeof remoteId !== "string") return null;
      const alias = aliasGet.get(table, remoteId) as { local_id: string } | undefined;
      if (alias && exists(table, alias.local_id)) return alias.local_id;
      return exists(table, remoteId) ? remoteId : null;
    };

    /* Subjects: find the same call or advert here, or copy it in. */
    const subjectMap = { opportunities: new Map<string, string>(), jobs: new Map<string, string>() };
    for (const kind of ["opportunities", "jobs"] as const) {
      const columns = columnsOf(kind);
      for (const remote of snapshot.subjects[kind] ?? []) {
        const remoteId = String(remote.id);
        let localId = localIdFor(kind, remoteId);
        if (!localId && remote.url) {
          const found = sqlite
            .prepare(
              `SELECT id FROM ${kind} WHERE url = ? AND source_id IS ? ORDER BY created_at LIMIT 1`,
            )
            .get(remote.url, remote.source_id ?? null) as { id: string } | undefined;
          localId = found?.id ?? null;
        }
        if (!localId) {
          const row = pick(remote, columns);
          if (row.source_id && !exists("sources", row.source_id)) row.source_id = null;
          insertRow(kind, row);
          localId = remoteId;
        }
        subjectMap[kind].set(remoteId, localId);
      }
    }

    for (const table of SYNCED_TABLES) {
      const columns = columnsOf(table);
      const remoteRows = snapshot.tables[table] ?? [];
      const remoteIds = new Set(remoteRows.map((row) => String(row.id)));
      const claimed = new Set<string>();

      // Index local rows by natural key, leaving out rows the remote already
      // knows (by their own id, or through an alias): those match directly.
      const known = new Set<string>();
      for (const id of remoteIds) {
        const localId = localIdFor(table, id);
        if (localId) known.add(localId);
      }
      const naturalIndex = new Map<string, string>();
      for (const local of sqlite.prepare(`SELECT * FROM ${table} ORDER BY created_at`).all() as Row[]) {
        const id = String(local.id);
        if (known.has(id)) continue;
        const key = NATURAL_KEY[table](local);
        if (!naturalIndex.has(key)) naturalIndex.set(key, id);
      }

      for (const remote of remoteRows) {
        const remoteId = String(remote.id);
        const row = pick(remote, columns);

        // Translate references into local ids; drop rows whose parent is missing.
        if (table === "applications") {
          if (row.opportunity_id) row.opportunity_id = subjectMap.opportunities.get(String(row.opportunity_id)) ?? null;
          if (row.job_id) row.job_id = subjectMap.jobs.get(String(row.job_id)) ?? null;
          if (!row.opportunity_id && !row.job_id) continue;
          if (row.project_id) row.project_id = localIdFor("projects", row.project_id);
        }
        if (table === "project_submissions") {
          row.project_id = localIdFor("projects", row.project_id);
          if (!row.project_id) continue;
        }
        if (table === "application_requirements") {
          row.application_id = localIdFor("applications", row.application_id);
          if (!row.application_id) continue;
        }

        let localId = localIdFor(table, remoteId);
        if (!localId) {
          const candidate = naturalIndex.get(NATURAL_KEY[table](row));
          if (candidate && !claimed.has(candidate)) {
            localId = candidate;
            aliasSet.run(table, remoteId, localId);
            counts.matched += 1;
          }
        }

        if (localId) {
          claimed.add(localId);
          const local = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(localId) as Row;
          if (Number(row.updated_at ?? 0) <= Number(local.updated_at ?? 0)) continue;

          // Files are per computer: keep this computer's attachment link.
          if (table === "application_requirements" && "file_id" in row) {
            row.file_id = row.file_id && exists("files", row.file_id) ? row.file_id : local.file_id ?? null;
          }
          delete row.id;
          delete row.created_at;
          updateRow(table, localId, row);
          counts.updated += 1;
          continue;
        }

        // Deleted here after the other computer last changed it: stay deleted.
        const tomb = tombGet.get(table, remoteId) as { deleted_at: number } | undefined;
        if (tomb && tomb.deleted_at >= Number(row.updated_at ?? 0)) continue;

        if (table === "application_requirements" && row.file_id && !exists("files", row.file_id)) {
          row.file_id = null;
        }
        insertRow(table, row);
        tombClear.run(table, remoteId);
        claimed.add(remoteId);
        counts.added += 1;
      }
    }

    /* Focus log: add the entries this computer lacks. Entries about something
       that only exists on the other computer are left out. */
    const focusColumns = columnsOf("focus_log");
    for (const remote of snapshot.focusLog ?? []) {
      const id = String(remote.id);
      if (exists("focus_log", id)) continue;
      const row = pick(remote, focusColumns);
      const subject = String(row.subject_id);
      let subjectId: string | null = null;
      if (row.subject_type === "application") subjectId = localIdFor("applications", subject);
      else if (row.subject_type === "opportunity")
        subjectId = subjectMap.opportunities.get(subject) ?? (exists("opportunities", subject) ? subject : null);
      else subjectId = exists("sources", subject) ? subject : null;
      if (!subjectId) continue;
      row.subject_id = subjectId;
      insertRow("focus_log", row);
      counts.added += 1;
    }

    // Deletions, children first so a cascade does not count twice.
    for (const table of [...SYNCED_TABLES].reverse()) {
      for (const tomb of snapshot.tombstones ?? []) {
        if (tomb.table !== table) continue;
        const localId = localIdFor(table, tomb.id);
        if (!localId) continue;
        const local = sqlite.prepare(`SELECT updated_at FROM ${table} WHERE id = ?`).get(localId) as
          | { updated_at: number }
          | undefined;
        // An edit here after the deletion wins over the deletion.
        if (!local || Number(local.updated_at) > tomb.deletedAt) continue;
        sqlite.prepare(`DELETE FROM ${table} WHERE id = ?`).run(localId);
        counts.deleted += 1;
      }
    }
  });

  run();
  return counts;
}

/* ------------------------------------------------------------------ */
/* One sync pass                                                       */
/* ------------------------------------------------------------------ */

/** Asks iCloud to download a file it has evicted; picked up on the next pass. */
function requestICloudDownload(file: string): void {
  if (process.platform !== "darwin") return;
  try {
    const child = spawn("brctl", ["download", file], { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // best effort
  }
}

function writeAtomically(file: string, content: string): void {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

export function runSync(): SyncResult {
  const at = new Date().toISOString();
  const folder = syncFolder();
  if (!folder) {
    return { ok: true, at, message: "not set up", devices: [] };
  }

  try {
    mkdirSync(folder, { recursive: true });
  } catch (error) {
    const message = `can't open the sync folder: ${error instanceof Error ? error.message : String(error)}`;
    return record({ ok: false, at, message, devices: [] });
  }

  const me = deviceIdentity();
  const devices: SyncResult["devices"] = [];
  let waiting = 0;

  for (const entry of readdirSync(/*turbopackIgnore: true*/ folder)) {
    const placeholder = ICLOUD_PLACEHOLDER.exec(entry);
    if (placeholder) {
      requestICloudDownload(path.join(/*turbopackIgnore: true*/ folder, placeholder[1]));
      waiting += 1;
      continue;
    }
    const match = DEVICE_FILE.exec(entry);
    if (!match || match[1] === me.id) continue;

    const file = path.join(/*turbopackIgnore: true*/ folder, entry);
    try {
      const snapshot = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as SyncSnapshot;
      if (snapshot.format !== SYNC_FORMAT) throw new Error("not a sync file");
      if (snapshot.version > SYNC_VERSION) {
        throw new Error("written by a newer version of the app — update this one");
      }
      const counts = mergeSnapshot(snapshot);
      devices.push({ id: snapshot.device.id, name: snapshot.device.name, writtenAt: snapshot.writtenAt, counts });
    } catch (error) {
      devices.push({
        id: match[1],
        name: "unknown",
        writtenAt: statSync(/*turbopackIgnore: true*/ file).mtime.toISOString(),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // Write our own file last, so it carries whatever we just merged in.
  const snapshot = buildSnapshot();
  const hash = contentHash(snapshot);
  const ownFile = path.join(folder, deviceFileName(me.id));
  if (hash !== getSetting("sync.last_written_hash", "") || !existsSync(ownFile)) {
    writeAtomically(ownFile, JSON.stringify(snapshot));
    setSetting("sync.last_written_hash", hash);
  }

  const totals = devices.reduce(
    (sum, device) => {
      if (!device.counts) return sum;
      sum.added += device.counts.added;
      sum.updated += device.counts.updated;
      sum.deleted += device.counts.deleted;
      return sum;
    },
    { added: 0, updated: 0, deleted: 0 },
  );
  const failed = devices.filter((device) => device.error);
  const others = devices.length === 0 ? "no other computers yet" : `${devices.length} other computer${devices.length === 1 ? "" : "s"}`;
  const changes =
    totals.added + totals.updated + totals.deleted === 0
      ? "nothing new"
      : `${totals.added} added, ${totals.updated} updated, ${totals.deleted} deleted`;
  const message = [
    others,
    changes,
    waiting ? `${waiting} waiting for iCloud to download` : "",
    failed.length ? `${failed.length} unreadable` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return record({ ok: failed.length === 0, at, message, devices });
}

function record(result: SyncResult): SyncResult {
  setSetting("sync.last_result", JSON.stringify(result));
  return result;
}

export function lastSyncResult(): SyncResult | null {
  try {
    return JSON.parse(getSetting("sync.last_result", "")) as SyncResult;
  } catch {
    return null;
  }
}
