import { RefreshCw } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { cn } from "@/lib/utils";
import { AutoSaveForm } from "@/components/auto-save-form";
import { buttonClass, inputClass, labelClass, primaryButtonClass } from "@/components/settings-ui";
import { saveDeviceNameAction, saveSyncSettingsAction, syncNowAction } from "@/server/actions";
import { getSetting } from "@/server/settings";
import { SyncProgress, SyncSubmit } from "@/components/sync-controls";
import { deviceIdentity, lastSyncResult, suggestedSyncFolder, syncRunning } from "@/server/sync/engine";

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
  const running = syncRunning();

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
            <SyncSubmit
              tip="Swap changes with the other Mac now instead of waiting up to five minutes"
              pendingLabel="Starting…"
              className={buttonClass}
            >
              <RefreshCw className="size-3.5" /> Sync now
            </SyncSubmit>
          </form>
        ) : null}
      </div>

      {params.sync_error ? (
        <p className="mt-3 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
          Sync problem: {params.sync_error}
        </p>
      ) : null}

      {enabled ? null : (
        <p className="mt-3 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
          Sync is off on this Mac, so nothing is being shared or received. Choose the same folder on every
          Mac and press Turn on sync.
        </p>
      )}

      <form action={saveSyncSettingsAction} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-[2]">
          <label htmlFor="sync_folder" className={labelClass}>
            Shared folder
          </label>
          <input spellCheck={false} autoCorrect="off" autoCapitalize="off"
            id="sync_folder"
            name="folder"
            type="text"
            defaultValue={folder || suggestedSyncFolder()}
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px]")}
          />
        </div>
        {enabled ? null : (
          <div className="min-w-44 flex-1">
            <label htmlFor="device_name" className={labelClass}>
              This Mac is called
            </label>
            <input id="device_name" name="device_name" type="text" defaultValue={device.name} className={cn(inputClass, "mt-1.5")} />
          </div>
        )}
        <div className="flex gap-2">
          <SyncSubmit
            tip={enabled ? "Move syncing to this folder" : "Start syncing through this folder"}
            name="intent"
            value="save"
            pendingLabel={enabled ? "Switching…" : "Turning on…"}
            className={primaryButtonClass}
          >
            {enabled ? "Use this folder" : "Turn on sync"}
          </SyncSubmit>
          {enabled ? (
            <button
              data-tip="Stop syncing. Nothing on this Mac is deleted"
              type="submit"
              name="intent"
              value="stop"
              className={buttonClass}
            >
              Turn off
            </button>
          ) : null}
        </div>
      </form>

      {enabled ? (
        <AutoSaveForm action={saveDeviceNameAction} className="mt-3 max-w-xs">
          <label htmlFor="device_name" className={labelClass}>
            This Mac is called
          </label>
          <input
            id="device_name"
            name="device_name"
            type="text"
            defaultValue={device.name}
            data-server={device.name}
            data-commit="blur"
            className={cn(inputClass, "mt-1.5")}
          />
        </AutoSaveForm>
      ) : null}

      {enabled && !result ? (
        <p className="mt-4 border-t border-line pt-3 text-[12px] text-ink-faint">
          Sync is on but has not run yet. Press Sync now.
        </p>
      ) : null}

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
