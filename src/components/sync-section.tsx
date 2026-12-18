import { RefreshCw } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { cn } from "@/lib/utils";
import { saveSyncSettingsAction, syncNowAction } from "@/server/actions";
import { getSetting } from "@/server/settings";
import { deviceIdentity, lastSyncResult, suggestedSyncFolder } from "@/server/sync/engine";

const inputClass =
  "block w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none";
const labelClass = "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";

function when(iso: string): string {
  return fmtDate(new Date(iso), getFormatPrefs(), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Settings → share projects and applications with the app on other computers. */
export function SyncSection({ params }: { params: { sync_error?: string } }) {
  const folder = getSetting("sync.folder", "");
  const device = deviceIdentity();
  const result = lastSyncResult();
  const enabled = folder.length > 0;

  return (
    <section className="card p-5 lg:col-span-2">
      <div className="flex items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 className="font-serif text-sm font-semibold text-ink">Sync between computers</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            Keeps projects, writing submissions, applications (with their checklists), research notes,
            your answer bank, attached files, starred jobs, your Focus choices and your preferences the
            same on every Mac that runs this app. Each Mac writes one file into a shared folder, such as
            iCloud Drive or Dropbox, and reads the others&rsquo; every five minutes. Point every Mac at
            the same folder. When the same thing is edited on two Macs, the later edit wins. Jobs and
            events the app finds itself, and API keys, stay on each Mac.
          </p>
        </div>
        {enabled ? (
          <form action={syncNowAction}>
            <button
              data-tip="Swap changes with the other Mac now instead of waiting up to five minutes"
              type="submit"
              className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              <RefreshCw className="size-3.5" /> Sync now
            </button>
          </form>
        ) : null}
      </div>

      {params.sync_error ? (
        <p className="mt-3 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
          Sync problem: {params.sync_error}
        </p>
      ) : null}

      <form action={saveSyncSettingsAction} className="mt-4 grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
        <div>
          <label htmlFor="sync_folder" className={labelClass}>
            Shared folder
          </label>
          <input
            id="sync_folder"
            name="folder"
            type="text"
            defaultValue={folder || suggestedSyncFolder()}
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px]")}
          />
        </div>
        <div>
          <label htmlFor="device_name" className={labelClass}>
            This Mac is called
          </label>
          <input
            id="device_name"
            name="device_name"
            type="text"
            defaultValue={device.name}
            className={cn(inputClass, "mt-1.5")}
          />
        </div>
        <div className="flex gap-2">
          <button
            data-tip={enabled ? "Save the sync folder" : "Start syncing through this folder"}
            type="submit"
            name="intent"
            value="save"
            className="rounded-md bg-accent px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
          >
            {enabled ? "Save" : "Turn on sync"}
          </button>
          {enabled ? (
            <button
              data-tip="Stop syncing. Nothing on this Mac is deleted"
              type="submit"
              name="intent"
              value="stop"
              className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              Turn off
            </button>
          ) : null}
        </div>
      </form>

      {enabled && result ? (
        <div className="mt-4 border-t border-line pt-3 text-[12px]">
          <p className={result.ok ? "text-ink-soft" : "text-danger"}>
            Last sync {when(result.at)}: {result.message}
          </p>
          {result.devices.length > 0 ? (
            <ul className="mt-2 space-y-1">
              {result.devices.map((other) => (
                <li key={other.id} className="flex items-center justify-between gap-3 text-[11.5px]">
                  <span className="text-ink">{other.name}</span>
                  <span className={other.error ? "text-danger" : "text-ink-faint"}>
                    {other.error ?? `last wrote ${when(other.writtenAt)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
