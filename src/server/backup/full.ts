import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import Database from "better-sqlite3";

import { closeDb, getDb, getSqlite } from "../db";
import { backupsDir, dataRoot, dbPath, documentsDir, ensureDataDirs, filesDir, rawDir } from "../db/paths";
import { getSetting, setSetting } from "../settings";

/**
 * Full backup and restore.
 *
 * One dated archive (.tar.gz) holds everything the app keeps: a consistent
 * snapshot of the database (made with SQLite's backup API, never a raw copy of
 * the live file), the attached files, saved raw pages and the imports folder.
 * Shared-project folders the app owns (shared/) are in it too. Settings, the
 * answer bank and notes live in the database, so they are in it.
 * API keys live in the Mac keychain and are deliberately not copied.
 *
 * The live database is only ever written in the data folder. Archives may go
 * anywhere, iCloud Drive included, because they are one finished file each,
 * written under a temporary name and renamed when complete.
 *
 * Both jobs run in the background: callers start one and poll `backupStatus()`.
 */

export const ARCHIVE_PREFIX = "total-submission-backup-";
export const SAFETY_PREFIX = "before-restore-";
const FORMAT = "total-submission-backup";
const FORMAT_VERSION = 1;
/** Folders under the data folder that travel in the archive, besides the database. */
const DATA_FOLDERS = ["files", "raw", "imports", "shared"] as const;
const STATUS_FILE = "backup-status.json";

export type BackupStatus = {
  state: "idle" | "running" | "done" | "error";
  kind: "backup" | "restore";
  /** What is happening now, in words for the person. */
  stage: string;
  /** Step number out of `steps`, for a progress bar. */
  step: number;
  steps: number;
  startedAt: string | null;
  finishedAt: string | null;
  /** Bytes of the archive written so far while it is being packed. */
  bytes: number;
  /** The result, or the reason it failed. */
  message: string;
  archive: string | null;
  /** True when the run was started by the schedule, not by a click. */
  automatic: boolean;
};

const IDLE: BackupStatus = {
  state: "idle",
  kind: "backup",
  stage: "",
  step: 0,
  steps: 0,
  startedAt: null,
  finishedAt: null,
  bytes: 0,
  message: "",
  archive: null,
  automatic: false,
};

const globalForBackup = globalThis as unknown as { __totalSubmissionBackup?: BackupStatus };

function current(): BackupStatus {
  return globalForBackup.__totalSubmissionBackup ?? lastFinished() ?? IDLE;
}

function update(patch: Partial<BackupStatus>): void {
  globalForBackup.__totalSubmissionBackup = { ...current(), ...patch };
}

/** The last finished run, kept in a file next to the database so a restore cannot erase it. */
function lastFinished(): BackupStatus | null {
  try {
    const parsed = JSON.parse(readFileSync(path.join(dataRoot(), STATUS_FILE), "utf8")) as BackupStatus;
    return parsed && typeof parsed.state === "string" ? { ...IDLE, ...parsed } : null;
  } catch {
    return null;
  }
}

function remember(status: BackupStatus): void {
  try {
    writeFileSync(path.join(dataRoot(), STATUS_FILE), JSON.stringify(status));
  } catch {
    // Not being able to note the result must not fail the backup itself.
  }
}

export function backupStatus(): BackupStatus {
  return current();
}

export function isBackupBusy(): boolean {
  return globalForBackup.__totalSubmissionBackup?.state === "running";
}

/* ------------------------------------------------------------------ */
/* Where backups go                                                    */
/* ------------------------------------------------------------------ */

/** The default folder: ~/Documents/Total Submission/Backups on a Mac. */
export function defaultBackupFolder(): string {
  return process.platform === "darwin" ? path.join(documentsDir(), "Backups") : backupsDir();
}

export function expandHome(input: string): string {
  const trimmed = input.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/")) return path.join(os.homedir(), trimmed.slice(2));
  return trimmed;
}

/** The folder chosen in Settings, or the default. */
export function backupFolder(): string {
  const chosen = expandHome(getSetting("backup.folder", ""));
  return chosen.startsWith("/") ? path.resolve(chosen) : defaultBackupFolder();
}

/** How many archives to keep (1 to 100). */
export function backupKeep(): number {
  const keep = Math.round(Number(getSetting("backup.keep", "8")));
  return Number.isFinite(keep) ? Math.min(100, Math.max(1, keep)) : 8;
}

/**
 * Why a folder cannot hold backups, or null when it can. The archives are
 * packed from the data folder, so a folder inside one of its packed folders
 * would be copied into itself.
 */
export function checkBackupFolder(folder: string): string | null {
  if (!folder.startsWith("/")) return "Give the full path of a folder, starting with / or ~.";
  const resolved = path.resolve(folder);
  for (const inside of [filesDir(), rawDir(), path.join(dataRoot(), "imports"), path.join(dataRoot(), "shared")]) {
    if (resolved === inside || resolved.startsWith(inside + path.sep)) {
      return "Choose a folder outside the app's own files, raw and imports folders.";
    }
  }
  if (resolved === dataRoot()) {
    return "Choose a folder other than the data folder itself; a backup next to the live database protects against little.";
  }
  try {
    mkdirSync(resolved, { recursive: true });
    const probe = path.join(resolved, `.write-test-${process.pid}`);
    writeFileSync(probe, "ok");
    rmSync(probe, { force: true });
  } catch (error) {
    return `The app cannot write to that folder (${error instanceof Error ? error.message : String(error)}).`;
  }
  return null;
}

export type BackupFile = {
  name: string;
  path: string;
  size: number;
  modified: Date;
  /** "backup" for the chosen folder, "safety" for copies made just before a restore. */
  kind: "backup" | "safety";
};

function listIn(dir: string, prefix: string, kind: BackupFile["kind"]): BackupFile[] {
  try {
    return readdirSync(dir)
      .filter((name) => name.startsWith(prefix) && name.endsWith(".tar.gz"))
      .map((name) => {
        const full = path.join(dir, name);
        const stats = statSync(full);
        return { name, path: full, size: stats.size, modified: stats.mtime, kind };
      })
      .filter((entry) => entry.size > 0);
  } catch {
    return [];
  }
}

/** Archives in the chosen folder, then the safety copies, newest first within each. */
export function listBackups(): BackupFile[] {
  const byDate = (a: BackupFile, b: BackupFile) => b.modified.getTime() - a.modified.getTime();
  return [
    ...listIn(backupFolder(), ARCHIVE_PREFIX, "backup").sort(byDate),
    ...listIn(backupsDir(), SAFETY_PREFIX, "safety").sort(byDate),
  ];
}

/** When the last successful backup finished, or null if there never was one. */
export function lastBackupAt(): Date | null {
  const newest = listIn(backupFolder(), ARCHIVE_PREFIX, "backup").sort(
    (a, b) => b.modified.getTime() - a.modified.getTime(),
  )[0];
  return newest?.modified ?? null;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function stamp(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

function run(command: string, args: string[]): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, COPYFILE_DISABLE: "1" } });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

function folderBytes(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(full).size;
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return { files, bytes };
}

/** Number of schema migrations a database has applied. */
function migrationCount(sqlite: Database.Database): number {
  try {
    return (sqlite.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get() as { n: number }).n;
  } catch {
    return 0;
  }
}

/** Number of migrations this build of the app knows. */
function knownMigrations(): number {
  try {
    const journal = JSON.parse(
      readFileSync(path.resolve(process.cwd(), "drizzle", "meta", "_journal.json"), "utf8"),
    ) as { entries: unknown[] };
    return journal.entries.length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function checkIntegrity(file: string): { migrations: number; tables: number } {
  const sqlite = new Database(file, { readonly: true });
  try {
    const rows = sqlite.pragma("integrity_check") as Array<{ integrity_check: string }>;
    if (rows.length !== 1 || rows[0].integrity_check !== "ok") {
      throw new Error(`The database in this archive is damaged (${rows[0]?.integrity_check ?? "unknown"}).`);
    }
    const tables = (
      sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table'").get() as { n: number }
    ).n;
    return { migrations: migrationCount(sqlite), tables };
  } finally {
    sqlite.close();
  }
}

/* ------------------------------------------------------------------ */
/* Back up                                                             */
/* ------------------------------------------------------------------ */

type BackupOptions = {
  folder: string;
  prefix?: string;
  /** Keep this many archives with this prefix in the folder; undefined keeps all. */
  keep?: number;
  /** For status text only. */
  report?: boolean;
};

async function writeArchive(options: BackupOptions): Promise<{ archive: string; size: number }> {
  const { folder, prefix = ARCHIVE_PREFIX, keep, report = true } = options;
  const steps = 4;
  const stage = (step: number, text: string) => {
    if (report) update({ step, steps, stage: text });
  };

  getDb(); // migrations and seeding have run before anything is copied
  ensureDataDirs();
  mkdirSync(folder, { recursive: true });

  const staging = mkdtempSync(path.join(os.tmpdir(), "ts-backup-"));
  let name = `${prefix}${stamp(new Date())}.tar.gz`;
  for (let n = 2; existsSync(path.join(folder, name)); n++) name = `${prefix}${stamp(new Date())}-${n}.tar.gz`;
  const finalPath = path.join(folder, name);
  const partial = path.join(folder, `.${name}.partial`);
  try {
    // 1. A consistent copy of the database. The backup API copies page by page
    // without blocking the app, and sees every committed change, WAL included.
    stage(1, "Copying the database");
    const snapshot = path.join(staging, "app.db");
    await getSqlite().backup(snapshot, {
      progress: ({ totalPages, remainingPages }) => {
        if (report && totalPages > 0) {
          update({ stage: `Copying the database (${Math.round(((totalPages - remainingPages) / totalPages) * 100)}%)` });
        }
        return 200;
      },
    });

    // 2. Check the copy before trusting it.
    stage(2, "Checking the copy");
    const checked = checkIntegrity(snapshot);
    const folders = DATA_FOLDERS.filter((dir) => existsSync(path.join(dataRoot(), dir)));
    const counted = folders.map((dir) => ({ dir, ...folderBytes(path.join(dataRoot(), dir)) }));
    writeFileSync(
      path.join(staging, "manifest.json"),
      JSON.stringify(
        {
          format: FORMAT,
          version: FORMAT_VERSION,
          createdAt: new Date().toISOString(),
          migrations: checked.migrations,
          tables: checked.tables,
          folders: Object.fromEntries(counted.map((c) => [c.dir, { files: c.files, bytes: c.bytes }])),
        },
        null,
        2,
      ),
    );

    // 3. Pack it. tar runs as its own process, so the app stays responsive.
    stage(3, "Packing files");
    const args = ["-czf", partial, "--exclude", ".DS_Store", "-C", staging, "app.db", "manifest.json"];
    if (folders.length > 0) args.push("-C", dataRoot(), ...folders);
    const poll = report
      ? setInterval(() => {
          try {
            update({ bytes: statSync(partial).size });
          } catch {
            // not created yet
          }
        }, 400)
      : null;
    let packed;
    try {
      packed = await run("tar", args);
    } finally {
      if (poll) clearInterval(poll);
    }
    if (packed.code !== 0) throw new Error(`Packing failed: ${packed.err.trim().slice(0, 200) || `tar exited ${packed.code}`}`);

    // 4. Read the archive back before keeping it, then give it its real name.
    stage(4, "Verifying the archive");
    const listing = await run("tar", ["-tzf", partial]);
    const entries = listing.out.split("\n").map((line) => line.replace(/^\.\//, ""));
    if (listing.code !== 0 || !entries.includes("app.db") || !entries.includes("manifest.json")) {
      throw new Error("The archive could not be read back, so it was discarded.");
    }
    renameSync(partial, finalPath);
    const size = statSync(finalPath).size;

    if (keep !== undefined) pruneArchives(folder, prefix, keep);
    return { archive: finalPath, size };
  } finally {
    rmSync(partial, { force: true });
    rmSync(staging, { recursive: true, force: true });
  }
}

/** Deletes the oldest archives of this kind beyond `keep`. Touches nothing else in the folder. */
export function pruneArchives(folder: string, prefix: string, keep: number): number {
  // Newest first by the date in the name, which a cloud folder cannot change.
  const old = listIn(folder, prefix, "backup")
    .sort((a, b) => b.name.localeCompare(a.name))
    .slice(Math.max(1, keep));
  for (const file of old) rmSync(file.path, { force: true });
  return old.length;
}

function humanSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

function begin(kind: BackupStatus["kind"], automatic: boolean): boolean {
  if (isBackupBusy()) return false;
  globalForBackup.__totalSubmissionBackup = {
    ...IDLE,
    state: "running",
    kind,
    stage: "Starting",
    startedAt: new Date().toISOString(),
    automatic,
  };
  return true;
}

function finish(patch: Partial<BackupStatus>): void {
  update({ ...patch, finishedAt: new Date().toISOString() });
  remember(current());
}

/**
 * Starts a full backup in the background and returns at once. Returns false
 * when one is already running. Await `done` (scheduler, tests) or poll
 * `backupStatus()` (the Settings page).
 */
export function startBackup(options: { automatic?: boolean; folder?: string } = {}): {
  started: boolean;
  done: Promise<BackupStatus>;
} {
  if (!begin("backup", options.automatic ?? false)) return { started: false, done: Promise.resolve(current()) };
  const folder = options.folder ?? backupFolder();
  const done = (async () => {
    try {
      const { archive, size } = await writeArchive({ folder, keep: backupKeep() });
      finish({ state: "done", stage: "Finished", archive, bytes: size, message: `Saved ${path.basename(archive)} (${humanSize(size)}).` });
    } catch (error) {
      finish({ state: "error", stage: "Failed", message: error instanceof Error ? error.message : String(error) });
    }
    return current();
  })();
  return { started: true, done };
}

/* ------------------------------------------------------------------ */
/* Restore                                                             */
/* ------------------------------------------------------------------ */

/** Names the archive may contain, so a hand-made one cannot write elsewhere. */
function allowedEntry(entry: string): boolean {
  const clean = entry.replace(/^\.\//, "").replace(/\/$/, "");
  if (clean === "" || clean === ".") return true;
  if (clean.startsWith("/") || clean.split("/").includes("..")) return false;
  const top = clean.split("/")[0];
  return top === "app.db" || top === "manifest.json" || (DATA_FOLDERS as readonly string[]).includes(top);
}

function assertPlainFiles(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const stats = lstatSync(full);
    if (stats.isSymbolicLink()) throw new Error("The archive contains a link, so it was not restored.");
    if (stats.isDirectory()) assertPlainFiles(full);
  }
}

/** Reads an archive without restoring it: what it holds and whether this app can take it. */
export async function inspectArchive(archive: string): Promise<{ createdAt: string; migrations: number }> {
  if (!existsSync(archive) || !statSync(archive).isFile()) throw new Error("That backup file was not found.");
  const listing = await run("tar", ["-tzf", archive]);
  if (listing.code !== 0) throw new Error("That file is not a readable backup archive.");
  const entries = listing.out.split("\n").filter(Boolean);
  if (!entries.every(allowedEntry)) throw new Error("That archive holds files a backup never contains, so it was not used.");
  const names = entries.map((entry) => entry.replace(/^\.\//, ""));
  if (!names.includes("app.db") || !names.includes("manifest.json")) {
    throw new Error("That is not a Total Submission backup (no database in it).");
  }
  const manifest = await run("tar", ["-xzOf", archive, "manifest.json"]);
  let parsed: { format?: string; version?: number; createdAt?: string; migrations?: number };
  try {
    parsed = JSON.parse(manifest.out);
  } catch {
    throw new Error("That backup's manifest is unreadable.");
  }
  if (parsed.format !== FORMAT) throw new Error("That is not a Total Submission backup.");
  if ((parsed.version ?? 0) > FORMAT_VERSION) throw new Error("That backup was made by a newer version of the app. Update the app first.");
  if ((parsed.migrations ?? 0) > knownMigrations()) {
    throw new Error("That backup was made by a newer version of the app. Update the app first.");
  }
  return { createdAt: parsed.createdAt ?? "", migrations: parsed.migrations ?? 0 };
}

/**
 * Replaces everything the app holds with the contents of an archive, in the
 * background. Nothing is touched until the archive has been unpacked and
 * checked, and a safety copy of the current data is saved first (in the data
 * folder's backups/ folder, as before-restore-….tar.gz). Callers must have
 * asked the person to confirm.
 */
export function startRestore(archive: string): { started: boolean; done: Promise<BackupStatus> } {
  if (!begin("restore", false)) return { started: false, done: Promise.resolve(current()) };
  const done = (async () => {
    let work: string | null = null;
    let safety: string | null = null;
    let replaced = false;
    try {
      update({ steps: 5, step: 1, stage: "Reading the backup" });
      await inspectArchive(archive);

      // Unpack beside the data folder so the final moves are renames on one disk.
      update({ step: 2, stage: "Unpacking and checking the backup" });
      ensureDataDirs();
      work = mkdtempSync(path.join(dataRoot(), ".restore-"));
      const extracted = await run("tar", ["-xzf", archive, "-C", work]);
      if (extracted.code !== 0) throw new Error(`Unpacking failed: ${extracted.err.trim().slice(0, 200)}`);
      assertPlainFiles(work);
      checkIntegrity(path.join(work, "app.db"));

      // Keep what is here now, so a restore can itself be undone.
      update({ step: 3, stage: "Saving a safety copy of your current data" });
      const saved = await writeArchive({ folder: backupsDir(), prefix: SAFETY_PREFIX, report: false });
      safety = saved.archive;

      update({ step: 4, stage: "Replacing your data" });
      const keepSettings = ["backup.folder", "backup.auto", "backup.keep"].map((key) => [key, getSetting(key, "")] as const);
      closeDb();
      const aside = path.join(work, ".replaced");
      mkdirSync(aside);
      const moved: Array<[string, string]> = [];
      try {
        const swap = (live: string, fresh: string | null, keepName: string) => {
          if (existsSync(live)) {
            renameSync(live, path.join(aside, keepName));
            moved.push([live, path.join(aside, keepName)]);
          }
          if (fresh && existsSync(fresh)) renameSync(fresh, live);
        };
        swap(`${dbPath()}-wal`, null, "app.db-wal");
        swap(`${dbPath()}-shm`, null, "app.db-shm");
        swap(dbPath(), path.join(work, "app.db"), "app.db");
        for (const dir of DATA_FOLDERS) swap(path.join(dataRoot(), dir), path.join(work, dir), dir);
      } catch (error) {
        // Put back what was moved, newest first.
        for (const [live, saved2] of moved.reverse()) {
          rmSync(live, { recursive: true, force: true });
          renameSync(saved2, live);
        }
        throw error;
      }

      replaced = true;
      update({ step: 5, stage: "Reopening the database" });
      ensureDataDirs();
      getDb(); // reopens, and migrates if the backup came from an older version
      for (const [key, value] of keepSettings) if (value) setSetting(key, value);

      finish({
        state: "done",
        stage: "Finished",
        archive: safety,
        message: `Restored ${path.basename(archive)}. Your data from just before is saved as ${path.basename(safety)}.`,
      });
    } catch (error) {
      try {
        getDb();
      } catch {
        // reported below
      }
      finish({
        state: "error",
        stage: "Failed",
        archive: safety,
        message:
          `${error instanceof Error ? error.message : String(error)}${replaced ? "" : " Your data was left as it was."}` +
          (safety ? ` A safety copy was saved as ${path.basename(safety)}.` : ""),
      });
    } finally {
      if (work) rmSync(work, { recursive: true, force: true });
    }
    return current();
  })();
  return { started: true, done };
}
