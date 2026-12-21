/**
 * Smoke test: full backup and restore, on a throwaway data folder.
 *
 *   npm run smoke:backup
 *
 * Makes data, backs it up, changes it, restores, and checks that the data and
 * the attached files are back, a safety copy was kept, old archives are pruned,
 * and bad archives and folders are refused.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-backup-smoke-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");
const out = path.join(os.tmpdir(), `ts-backup-out-${process.pid}`);
mkdirSync(out, { recursive: true });

const { closeDb, getDb } = await import("../src/server/db");
const { filesDir, rawDir, backupsDir, ensureDataDirs } = await import("../src/server/db/paths");
const { getSetting, setSetting } = await import("../src/server/settings");
const { DEFAULT_SETTINGS } = await import("../src/server/db/seed-data");
const full = await import("../src/server/backup/full");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

ensureDataDirs();
getDb();

// Settings added for backup have safe defaults and never sync between Macs.
const { isSyncedSetting } = await import("../src/server/sync/engine");
for (const key of ["backup.folder", "backup.auto", "backup.keep"]) {
  check(`${key} has a default`, key in DEFAULT_SETTINGS);
  check(`${key} is not synced`, !isSyncedSetting(key));
}
check("automatic backup is off by default", getSetting("backup.auto", "x") === "false");

// Data to protect.
setSetting("test.marker", "before");
writeFileSync(path.join(filesDir(), "one.txt"), "attached file, version one");
writeFileSync(path.join(rawDir(), "page.html"), "<p>saved page</p>");
mkdirSync(path.join(dir, "shared", "space1"), { recursive: true });
writeFileSync(path.join(dir, "shared", "space1", "member-a.json"), "{}");
setSetting("backup.folder", out);

// Refused folders.
check("a folder inside the files folder is refused", full.checkBackupFolder(path.join(filesDir(), "x")) !== null);
check("a relative path is refused", full.checkBackupFolder("relative/path") !== null);
check("the data folder itself is refused", full.checkBackupFolder(dir) !== null);
check("a normal folder is accepted", full.checkBackupFolder(out) === null);

// Back up.
const first = full.startBackup();
check("backup starts", first.started);
check("a second backup is refused while one runs", !full.startBackup().started);
const result = await first.done;
check("backup finishes", result.state === "done", result.message);
const archive = result.archive!;
check("one dated archive exists", existsSync(archive) && /total-submission-backup-\d{4}-\d{2}-\d{2}-\d{6}\.tar\.gz$/.test(archive));
const listing = spawnSync("tar", ["-tzf", archive], { encoding: "utf8" }).stdout;
check("archive holds database, manifest and files", /app\.db/.test(listing) && /manifest\.json/.test(listing) && /files\/one\.txt/.test(listing) && /raw\/page\.html/.test(listing) && /shared\/space1\/member-a\.json/.test(listing));
check("archive does not hold the live -wal file or other backups", !/-wal|backups\//.test(listing));
check("no partial files left behind", readdirSync(out).every((name) => !name.endsWith(".partial")));
check("the last result survives in the status file", full.backupStatus().state === "done");

// Change everything, then restore.
setSetting("test.marker", "after");
writeFileSync(path.join(filesDir(), "one.txt"), "changed");
writeFileSync(path.join(filesDir(), "two.txt"), "added later");
const restore = await full.startRestore(archive).done;
check("restore finishes", restore.state === "done", restore.message);
check("data is back as it was", getSetting("test.marker", "") === "before");
check("attached file is back as it was", readFileSync(path.join(filesDir(), "one.txt"), "utf8") === "attached file, version one");
check("a file added after the backup is gone", !existsSync(path.join(filesDir(), "two.txt")));
check("this Mac's backup folder is kept", getSetting("backup.folder", "") === out);
const safety = readdirSync(backupsDir()).filter((name) => name.startsWith("before-restore-"));
check("a safety copy was made first", safety.length === 1);
check("no restore scratch folders left", readdirSync(dir).every((name) => !name.startsWith(".restore-")));

// The safety copy undoes the restore.
const undo = await full.startRestore(path.join(backupsDir(), safety[0])).done;
check("the safety copy restores", undo.state === "done" && getSetting("test.marker", "") === "after" && existsSync(path.join(filesDir(), "two.txt")), undo.message);

// Bad archives change nothing.
const evilDir = mkdtempSync(path.join(os.tmpdir(), "ts-evil-"));
writeFileSync(path.join(evilDir, "notes.txt"), "not a backup");
spawnSync("tar", ["-czf", path.join(evilDir, "plain.tar.gz"), "-C", evilDir, "notes.txt"]);
spawnSync("tar", ["-czPf", path.join(evilDir, "abs.tar.gz"), path.join(evilDir, "notes.txt")]);
writeFileSync(path.join(evilDir, "garbage.tar.gz"), "nope");
for (const name of ["plain.tar.gz", "abs.tar.gz", "garbage.tar.gz"]) {
  const before = getSetting("test.marker", "");
  const bad = await full.startRestore(path.join(evilDir, name)).done;
  check(`${name} is refused and nothing changes`, bad.state === "error" && getSetting("test.marker", "") === before, bad.message);
}
check("a missing file is refused", (await full.startRestore(path.join(evilDir, "missing.tar.gz")).done).state === "error");

// Keeping only the last few.
for (let i = 0; i < 4; i++) {
  writeFileSync(path.join(out, `total-submission-backup-2020-01-0${i + 1}-000000.tar.gz`), "x".repeat(10));
}
writeFileSync(path.join(out, "my-own-notes.tar.gz"), "keep me");
setSetting("backup.keep", "2");
await full.startBackup().done;
const left = readdirSync(out).filter((name) => name.startsWith("total-submission-backup-"));
check("only the last 2 archives are kept", left.length === 2, left.join(", "));
check("files that are not ours are never deleted", existsSync(path.join(out, "my-own-notes.tar.gz")));

closeDb();
rmSync(dir, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
rmSync(evilDir, { recursive: true, force: true });
if (failures > 0) {
  console.error(`\n${failures} backup check(s) failed`);
  process.exit(1);
}
console.log("\nbackup smoke passed");
