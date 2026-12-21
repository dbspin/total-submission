import { readdirSync, statSync } from "node:fs";
import path from "node:path";

import { BackupPanel } from "@/components/backup-panel";
import { fmtDate } from "@/lib/locale";
import { backupStatus, backupFolder, backupKeep, defaultBackupFolder, listBackups } from "@/server/backup/full";
import { backupsDir } from "@/server/db/paths";
import { getFormatPrefs } from "@/server/format";
import { getSetting } from "@/server/settings";

/** Newest of the nightly database-only snapshots kept inside the data folder. */
function nightlyInfo(): { count: number; latest: Date | null } {
  try {
    const rows = readdirSync(backupsDir())
      .filter((name) => /^app-\d{4}-\d{2}-\d{2}(-\d{4})?\.db$/.test(name))
      .map((name) => statSync(path.join(backupsDir(), name)).mtime);
    return { count: rows.length, latest: rows.sort((a, b) => b.getTime() - a.getTime())[0] ?? null };
  } catch {
    return { count: 0, latest: null };
  }
}

/** Settings → Backup: full backups to a folder you choose, and restoring from one. */
export function BackupSection() {
  const prefs = getFormatPrefs();
  const when = (date: Date) =>
    fmtDate(date, prefs, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const nightly = nightlyInfo();

  return (
    <BackupPanel
      initialStatus={backupStatus()}
      folder={getSetting("backup.folder", "")}
      effectiveFolder={backupFolder()}
      defaultFolder={defaultBackupFolder()}
      auto={getSetting("backup.auto", "false") === "true"}
      keep={backupKeep()}
      isMac={process.platform === "darwin"}
      files={listBackups().map((file) => ({
        name: file.name,
        size: file.size,
        kind: file.kind,
        modified: when(file.modified),
      }))}
      nightly={
        nightly.count > 0 && nightly.latest
          ? `${nightly.count} nightly database snapshot${nightly.count === 1 ? "" : "s"} in the data folder, the latest ${when(nightly.latest)}.`
          : "No nightly database snapshots yet."
      }
    />
  );
}
