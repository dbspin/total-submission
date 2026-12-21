import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { getSqlite } from "../db";
import { filesDir } from "../db/paths";
import { getSetting, setSetting } from "../settings";
import { probeSyncFolder } from "./folder-access";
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
 * "not now" on one Mac holds on the other. Version 2 adds research notes, the
 * answer bank, attached files (the details in the snapshot, the bytes in a
 * `files/` folder next to it, named by their hash), the jobs you starred or
 * archived, and your preferences (a fixed list of settings).
 *
 * What never travels: the scraped jobs and events lists (each Mac finds its
 * own), API keys, the sync folder's own address, and the database file itself.
 * A live SQLite file must not sit in iCloud — it can be corrupted by two
 * writers — which is why the app carries rows, not the file.
 */

export const SYNC_FORMAT = "total-submission-sync";
export const SYNC_VERSION = 2;

/** Largest attached file the sync folder will carry (bigger ones stay on their own Mac). */
const MAX_BLOB_BYTES = 200 * 1024 * 1024;

export type Row = Record<string, unknown>;

export type SyncSnapshot = {
  format: typeof SYNC_FORMAT;
  version: number;
  device: { id: string; name: string };
  writtenAt: string;
  tables: Record<SyncedTable, Row[]>;
  subjects: { opportunities: Row[]; jobs: Row[] };
  /** Focus mode history. Append-only, so merging is "add what is missing". Absent in older files. */
  focusLog?: Row[];
  /** Preferences from the allowed list below. Absent in version 1 files. */
  settings?: Row[];
  tombstones: Array<{ table: SyncedTable; id: string; deletedAt: number }>;
};

export type MergeCounts = { added: number; updated: number; deleted: number; matched: number };

export type SyncResult = {
  ok: boolean;
  at: string;
  message: string;
  /** "permission": macOS blocked the folder, so Settings shows the steps to allow it. */
  help?: "permission";
  devices: Array<{ id: string; name: string; writtenAt: string; counts?: MergeCounts; error?: string }>;
};

/* ------------------------------------------------------------------ */
/* Which settings travel                                               */
/* ------------------------------------------------------------------ */

const SETTING_PREFIXES = ["jobs.", "events.", "profile.", "focus.", "places."];
const SETTING_KEYS = new Set([
  "ui.look",
  "deadline.reminder_days",
  "notifications.desktop",
  "notifications.frequency",
  "filmfreeway.profile",
]);
/** Bookkeeping that belongs to one Mac, and anything that could be a secret. */
const SETTING_NEVER = /(last_|_last|schema_version|token|secret|password|api_key)/;

/** True for a preference worth sharing. Everything else (sync.*, llm.*, keys) stays put. */
export function isSyncedSetting(key: string): boolean {
  if (SETTING_NEVER.test(key)) return false;
  return SETTING_KEYS.has(key) || SETTING_PREFIXES.some((prefix) => key.startsWith(prefix));
}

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

/**
 * Sample data never leaves this computer. That covers the `sample-` rows and
 * anything the person started from a sample call or advert, which belongs to it.
 */
function sampleFilter(table: SyncedTable): string {
  const notSampleApp = `COALESCE(opportunity_id, job_id, '') NOT LIKE 'sample-%'`;
  if (table === "applications") return `id NOT LIKE 'sample-%' AND ${notSampleApp}`;
  if (table === "application_requirements") {
    return `id NOT LIKE 'sample-%' AND application_id IN (SELECT id FROM applications WHERE id NOT LIKE 'sample-%' AND ${notSampleApp})`;
  }
  return `id NOT LIKE 'sample-%'`;
}

export function buildSnapshot(): SyncSnapshot {
  const sqlite = getSqlite();
  const device = deviceIdentity();

  const tables = {} as Record<SyncedTable, Row[]>;
  for (const table of SYNCED_TABLES) {
    tables[table] = sqlite.prepare(`SELECT * FROM ${table} WHERE ${sampleFilter(table)} ORDER BY id`).all() as Row[];
  }

  // The funding calls and adverts that something here points at: an application,
  // a research note, or an attached file. Jobs also include the ones you starred or archived.
  const opportunities = sqlite
    .prepare(
      `SELECT * FROM opportunities WHERE id NOT LIKE 'sample-%' AND id IN (
         SELECT opportunity_id FROM applications WHERE opportunity_id IS NOT NULL
         UNION SELECT opportunity_id FROM research_notes WHERE opportunity_id IS NOT NULL
         UNION SELECT owner_id FROM files WHERE owner_type = 'opportunity'
       ) ORDER BY id`,
    )
    .all() as Row[];
  const jobs = sqlite
    .prepare(
      `SELECT * FROM jobs WHERE id NOT LIKE 'sample-%' AND (starred = 1 OR archived = 1 OR id IN (
         SELECT job_id FROM applications WHERE job_id IS NOT NULL
         UNION SELECT job_id FROM research_notes WHERE job_id IS NOT NULL
       )) ORDER BY id`,
    )
    .all() as Row[];

  const settings = (
    sqlite.prepare(`SELECT key, value, updated_at FROM settings ORDER BY key`).all() as Row[]
  ).filter((row) => isSyncedSetting(String(row.key)));

  const focusLog = sqlite.prepare(`SELECT * FROM focus_log WHERE subject_id NOT LIKE 'sample-%' ORDER BY id`).all() as Row[];

  const tombstones = (
    sqlite
      .prepare(
        `SELECT table_name, row_id, deleted_at FROM sync_tombstones ORDER BY table_name, row_id`,
      )
      .all() as Array<{ table_name: string; row_id: string; deleted_at: number }>
  )
    .filter((row) => (SYNCED_TABLES as readonly string[]).includes(row.table_name))
    .filter((row) => !row.row_id.startsWith("sample-"))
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
    settings,
    tombstones,
  };
}

/** Hash of the content only, so an unchanged database does not rewrite the file. */
function contentHash(snapshot: SyncSnapshot): string {
  const { tables, subjects, tombstones, device, focusLog, settings } = snapshot;
  return createHash("sha256")
    .update(JSON.stringify({ tables, subjects, focusLog, settings, tombstones, name: device.name }))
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
  research_notes: (row) => [norm(row.title), day(row.created_at)].join("|"),
  // The same answer slot (key + language) can only exist once, so it is the identity.
  answer_bank: (row) => [norm(row.key), norm(row.language)].join("|"),
  files: (row) => [row.owner_type, row.owner_id, norm(row.title), row.sha256 ?? ""].join("|"),
};

export function columnsOf(table: string): Set<string> {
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

/** Where a synced file's bytes live on this Mac, whatever path the other Mac stored. */
function localStoragePath(remotePath: unknown): string | null {
  if (typeof remotePath !== "string" || !remotePath) return null;
  const name = path.basename(remotePath.replace(/\\/g, "/"));
  if (!name || name === "." || name === "..") return null;
  return path.join(filesDir(), name);
}

function insideFilesDir(file: string): boolean {
  const root = path.resolve(filesDir()) + path.sep;
  return path.resolve(file).startsWith(root);
}

/**
 * Merges one computer's snapshot into this database, in one transaction.
 * Exported for the smoke test; normal callers use `runSync`.
 */
export type MergeOptions = {
  /**
   * Shared projects: called when a row exists on both sides and the other side's
   * copy is about to be considered. Returning true leaves the row alone (a clash
   * that someone has to decide).
   */
  holdBack?: (table: SyncedTable, local: Row, remote: Row) => boolean;
  /** Shared projects only ever match by id: two unrelated notes with the same title are not one note. */
  matchByNaturalKey?: boolean;
};

export function mergeSnapshot(snapshot: SyncSnapshot, options: MergeOptions = {}): MergeCounts {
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
          if (kind === "jobs") counts.added += 1;
        } else if (kind === "jobs") {
          // A job both Macs scraped: carry over a star or archive done on the other one.
          const local = sqlite.prepare(`SELECT starred, archived, updated_at FROM jobs WHERE id = ?`).get(localId) as
            | { starred: number; archived: number; updated_at: number }
            | undefined;
          const remoteStarred = remote.starred ? 1 : 0;
          const remoteArchived = remote.archived ? 1 : 0;
          if (
            local &&
            Number(remote.updated_at ?? 0) > Number(local.updated_at ?? 0) &&
            (local.starred !== remoteStarred || local.archived !== remoteArchived)
          ) {
            sqlite
              .prepare(`UPDATE jobs SET starred = ?, archived = ?, updated_at = ? WHERE id = ?`)
              .run(remoteStarred, remoteArchived, Number(remote.updated_at), localId);
            counts.updated += 1;
          }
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
          row.file_id = row.file_id ? localIdFor("files", row.file_id) : null;
        }
        if (table === "research_notes") {
          row.opportunity_id = row.opportunity_id ? subjectMap.opportunities.get(String(row.opportunity_id)) ?? null : null;
          row.job_id = row.job_id ? subjectMap.jobs.get(String(row.job_id)) ?? null : null;
          row.project_id = row.project_id ? localIdFor("projects", row.project_id) : null;
        }
        if (table === "files") {
          const ownerId = String(row.owner_id);
          const owner =
            row.owner_type === "project"
              ? localIdFor("projects", ownerId)
              : row.owner_type === "application"
                ? localIdFor("applications", ownerId)
                : row.owner_type === "note"
                  ? localIdFor("research_notes", ownerId)
                  : row.owner_type === "opportunity"
                    ? subjectMap.opportunities.get(ownerId) ?? null
                    : row.owner_type === "bank"
                      ? "library" // the answer bank shelf has one fixed owner
                      : null;
          if (!owner) continue;
          row.owner_id = owner;
          // Paths are per computer: a new file lands in this Mac's own files folder.
          row.storage_path = localStoragePath(remote.storage_path);
        }

        let localId = localIdFor(table, remoteId);
        if (!localId && options.matchByNaturalKey !== false) {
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
          if (options.holdBack?.(table, local, remote)) continue;
          if (Number(row.updated_at ?? 0) <= Number(local.updated_at ?? 0)) continue;

          // An attachment that has not arrived yet must not unlink the one already here.
          if (table === "application_requirements" && !row.file_id && remote.file_id) {
            row.file_id = local.file_id ?? null;
          }
          // Where a file sits on disk is this Mac's own business.
          if (table === "files") delete row.storage_path;
          delete row.id;
          delete row.created_at;
          updateRow(table, localId, row);
          counts.updated += 1;
          continue;
        }

        // Deleted here after the other computer last changed it: stay deleted.
        const tomb = tombGet.get(table, remoteId) as { deleted_at: number } | undefined;
        if (tomb && tomb.deleted_at >= Number(row.updated_at ?? 0)) continue;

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

    /* Preferences: newest wins, key by key, from the allowed list only. */
    const settingGet = sqlite.prepare(`SELECT updated_at FROM settings WHERE key = ?`);
    const settingPut = sqlite.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );
    for (const remote of snapshot.settings ?? []) {
      const key = String(remote.key ?? "");
      if (!isSyncedSetting(key) || typeof remote.value !== "string") continue;
      const local = settingGet.get(key) as { updated_at: number } | undefined;
      const remoteAt = Number(remote.updated_at ?? 0);
      if (local && remoteAt <= Number(local.updated_at ?? 0)) continue;
      settingPut.run(key, remote.value, remoteAt);
      counts[local ? "updated" : "added"] += 1;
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
        const doomed =
          table === "files"
            ? (sqlite.prepare(`SELECT storage_path FROM files WHERE id = ?`).get(localId) as
                | { storage_path: string | null }
                | undefined)
            : undefined;
        sqlite.prepare(`DELETE FROM ${table} WHERE id = ?`).run(localId);
        counts.deleted += 1;
        // The attached file's bytes go with it, but only from this app's own files folder.
        if (doomed?.storage_path && insideFilesDir(doomed.storage_path)) {
          try {
            unlinkSync(doomed.storage_path);
          } catch {
            // already gone
          }
        }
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
export function requestICloudDownload(file: string): void {
  if (process.platform !== "darwin") return;
  try {
    const child = spawn("brctl", ["download", file], { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // best effort
  }
}

export function writeAtomically(file: string, content: string | Buffer): void {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  writeFileSync(tmp, content);
  renameSync(tmp, file);
}

/* ------------------------------------------------------------------ */
/* Attached files: the bytes                                           */
/* ------------------------------------------------------------------ */

const SHA = /^[0-9a-f]{64}$/;

const sha256Of = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

type FileRow = { sha256: string; storage_path: string };

function fileRows(): FileRow[] {
  return getSqlite()
    .prepare(`SELECT sha256, storage_path FROM files WHERE sha256 IS NOT NULL AND storage_path IS NOT NULL`)
    .all() as FileRow[];
}

/** Copies one attached file into the sync folder. */
function exportOne(row: FileRow, dir: string, only?: Set<string>): "copied" | "skipped" | null {
  if (!SHA.test(row.sha256)) return null;
  if (only && !only.has(row.sha256)) return null;
  const target = path.join(dir, row.sha256);
  if (existsSync(target) || existsSync(path.join(dir, `.${row.sha256}.icloud`))) return null;
  try {
    if (!existsSync(row.storage_path)) return null;
    if (statSync(row.storage_path).size > MAX_BLOB_BYTES) return "skipped";
    const bytes = readFileSync(row.storage_path);
    if (sha256Of(bytes) !== row.sha256) return null; // changed on disk since it was recorded: don't spread it
    mkdirSync(dir, { recursive: true });
    writeAtomically(target, bytes);
    return "copied";
  } catch {
    // One unreadable file must not stop the sync.
    return null;
  }
}

/**
 * Puts a copy of every attached file into `<sync folder>/files/<sha256>`.
 * Named by content, so the same bytes are never written twice and two Macs
 * can never disagree about a name. Existing copies are left alone.
 */
export function exportFileBytes(
  folder: string,
  only?: Set<string>,
): { copied: number; skipped: number } {
  const dir = path.join(folder, "files");
  let copied = 0;
  let skipped = 0;
  for (const row of fileRows()) {
    const outcome = exportOne(row, dir, only);
    if (outcome === "copied") copied += 1;
    if (outcome === "skipped") skipped += 1;
  }
  return { copied, skipped };
}

/** Same as exportFileBytes, but lets the app answer pages between files. */
export async function exportFileBytesAsync(folder: string): Promise<{ copied: number; skipped: number }> {
  const dir = path.join(folder, "files");
  let copied = 0;
  let skipped = 0;
  for (const row of fileRows()) {
    const outcome = exportOne(row, dir);
    if (outcome === "copied") copied += 1;
    if (outcome === "skipped") skipped += 1;
    await yieldToApp();
  }
  return { copied, skipped };
}

const yieldToApp = () => new Promise<void>((resolve) => setImmediate(resolve));

function importOne(row: FileRow, dir: string): "copied" | "waiting" | null {
  if (!SHA.test(row.sha256) || existsSync(row.storage_path)) return null;
  // Only ever write inside this app's own files folder.
  if (!insideFilesDir(row.storage_path)) return null;
  const source = path.join(dir, row.sha256);
  if (!existsSync(source)) {
    if (existsSync(path.join(dir, `.${row.sha256}.icloud`))) {
      requestICloudDownload(source);
      return "waiting";
    }
    return null;
  }
  try {
    const bytes = readFileSync(source);
    if (sha256Of(bytes) !== row.sha256) return null;
    mkdirSync(path.dirname(row.storage_path), { recursive: true });
    writeFileSync(row.storage_path, bytes, { flag: "wx" });
    return "copied";
  } catch {
    // Appears next pass if it was a passing problem.
    return null;
  }
}

/**
 * Brings in the bytes of attached files this Mac has a record for but no copy
 * of. Never overwrites a file that is already there, and checks the hash.
 */
export function importFileBytes(folder: string): { copied: number; waiting: number } {
  const dir = path.join(folder, "files");
  let copied = 0;
  let waiting = 0;
  for (const row of fileRows()) {
    const outcome = importOne(row, dir);
    if (outcome === "copied") copied += 1;
    if (outcome === "waiting") waiting += 1;
  }
  return { copied, waiting };
}

export async function importFileBytesAsync(folder: string): Promise<{ copied: number; waiting: number }> {
  const dir = path.join(folder, "files");
  let copied = 0;
  let waiting = 0;
  for (const row of fileRows()) {
    const outcome = importOne(row, dir);
    if (outcome === "copied") copied += 1;
    if (outcome === "waiting") waiting += 1;
    await yieldToApp();
  }
  return { copied, waiting };
}

export function runSync(options: { files?: boolean } = {}): SyncResult {
  const at = new Date().toISOString();
  const folder = syncFolder();
  if (!folder) {
    return { ok: true, at, message: "not set up", devices: [] };
  }

  const problem = probeSyncFolder(folder);
  if (problem) {
    return record({
      ok: false,
      at,
      message: problem.message,
      help: problem.permission ? "permission" : undefined,
      devices: [],
    });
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

  // Attached files: take in what the others left, and leave ours for them.
  // The app's own runs skip this here and do it afterwards without blocking pages.
  let fileNote = "";
  if (options.files !== false) {
    try {
      fileNote = describeFiles(importFileBytes(folder), exportFileBytes(folder));
    } catch {
      fileNote = "";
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
    fileNote,
    failed.length ? `${failed.length} unreadable` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return record({ ok: failed.length === 0, at, message, devices });
}

function describeFiles(
  incoming: { copied: number; waiting: number },
  outgoing: { skipped: number },
): string {
  return [
    incoming.copied ? `${incoming.copied} file${incoming.copied === 1 ? "" : "s"} copied in` : "",
    incoming.waiting ? `${incoming.waiting} file${incoming.waiting === 1 ? "" : "s"} waiting for iCloud` : "",
    outgoing.skipped ? `${outgoing.skipped} too big to share` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

let inFlight: Promise<SyncResult> | null = null;

/** True while a sync started by the app is still copying files. */
export function syncRunning(): boolean {
  return inFlight !== null;
}

/**
 * What the app uses: merges the other computers' changes straight away, then
 * copies attached files across a few at a time so pages keep answering. A run
 * already in progress is joined, not repeated.
 */
export function runSyncInBackground(): Promise<SyncResult> {
  if (inFlight) return inFlight;
  const run = (async () => {
    const core = runSync({ files: false });
    const folder = syncFolder();
    if (!folder || (!core.ok && core.devices.length === 0)) return core;
    try {
      const incoming = await importFileBytesAsync(folder);
      const outgoing = await exportFileBytesAsync(folder);
      const note = describeFiles(incoming, outgoing);
      return record(note ? { ...core, message: `${core.message} · ${note}` } : core);
    } catch {
      return core;
    }
  })().finally(() => {
    inFlight = null;
  });
  inFlight = run;
  return run;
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
