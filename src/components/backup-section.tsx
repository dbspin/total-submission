import { readdirSync, statSync } from "node:fs";
import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import path from "node:path";

import { backupNowAction } from "@/server/actions";
import { backupsDir } from "@/server/db/paths";

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Nightly snapshots, listed with a manual "back up now". */
export function BackupSection() {
  const dir = backupsDir();
  let entries: Array<{ name: string; size: number; modified: Date }> = [];

  try {
    entries = readdirSync(dir)
      .filter((name) => name.endsWith(".db"))
      .map((name) => {
        const stats = statSync(path.join(dir, name));
        return { name, size: stats.size, modified: stats.mtime };
      })
      .sort((a, b) => b.modified.getTime() - a.modified.getTime())
      .slice(0, 6);
  } catch {
    entries = [];
  }

  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">Backups</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            Nightly at 03:00, kept 14 days. Years of applications should not depend on one file.
          </p>
        </div>
        <form action={backupNowAction}>
          <button
            data-tip="Make a backup of the database straight away"
            type="submit"
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            Back up now
          </button>
        </form>
      </div>

      {entries.length === 0 ? (
        <p className="mt-3 text-[12px] text-ink-faint">No snapshots yet.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {entries.map((entry) => (
            <li key={entry.name} className="flex items-center justify-between text-[11.5px]">
              <span className="font-mono text-ink-soft">{entry.name}</span>
              <span className="text-ink-faint">
                {humanSize(entry.size)} ·{" "}
                {fmtDate(entry.modified, getFormatPrefs(), {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-3 break-all font-mono text-[10.5px] leading-relaxed text-ink-faint">{dir}</p>
    </section>
  );
}
