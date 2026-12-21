"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { FolderOpen } from "lucide-react";

import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, SettingsCard, buttonClass, inputClass, labelClass, primaryButtonClass } from "@/components/settings-ui";
import {
  openBackupFolderAction,
  saveBackupSettingsAction,
  startBackupAction,
  startRestoreAction,
} from "@/server/actions";
import { cn } from "@/lib/utils";

type Status = {
  state: "idle" | "running" | "done" | "error";
  kind: "backup" | "restore";
  stage: string;
  step: number;
  steps: number;
  startedAt: string | null;
  finishedAt: string | null;
  bytes: number;
  message: string;
  archive: string | null;
  automatic: boolean;
};

type FileRow = { name: string; size: number; kind: "backup" | "safety"; modified: string };

function humanSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function BackupPanel({
  initialStatus,
  folder,
  effectiveFolder,
  defaultFolder,
  auto,
  keep,
  isMac,
  files,
  nightly,
}: {
  initialStatus: Status;
  folder: string;
  effectiveFolder: string;
  defaultFolder: string;
  auto: boolean;
  keep: number;
  isMac: boolean;
  files: FileRow[];
  nightly: string;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initialStatus);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [typedPath, setTypedPath] = useState("");
  const [pending, startTransition] = useTransition();
  const wasRunning = useRef(initialStatus.state === "running");
  const running = status.state === "running";

  // While something runs, ask how far it has got. When it stops, reload the list.
  useEffect(() => {
    if (!running) {
      if (wasRunning.current) {
        wasRunning.current = false;
        router.refresh();
      }
      return;
    }
    wasRunning.current = true;
    const timer = window.setInterval(async () => {
      try {
        const next = (await (await fetch("/api/backup", { cache: "no-store" })).json()) as Status;
        setStatus(next);
      } catch {
        // the app may be busy; try again on the next beat
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [running, router]);

  const begin = (call: () => Promise<{ error?: string }>) => {
    setProblem(null);
    startTransition(async () => {
      const result = await call();
      if (result.error) {
        setProblem(result.error);
        return;
      }
      setConfirming(null);
      setStatus((old) => ({ ...old, state: "running", stage: "Starting", step: 0, bytes: 0, message: "" }));
    });
  };

  const restoring = running && status.kind === "restore";

  return (
    <SettingsCard
      id="backups"
      section="data"
      wide
      title="Backup"
      blurb="One file with everything: projects, applications, notes, your answer bank, settings, attached files and saved pages. It is a copy made while the app keeps working, so nothing is half-written. Passwords and API keys stay in your Mac's keychain and are not included. Keep a copy somewhere other than this disk; iCloud Drive is fine for backups."
      actions={
        <div className="flex gap-2">
          {isMac ? (
            <form action={openBackupFolderAction}>
              <button type="submit" data-tip="Open the backup folder in Finder" className={buttonClass}>
                <FolderOpen className="size-3.5" /> Show in Finder
              </button>
            </form>
          ) : null}
          <button
            type="button"
            data-tip="Make a backup now. It runs in the background; you can carry on"
            disabled={running || pending}
            onClick={() => begin(startBackupAction)}
            className={buttonClass}
          >
            Back up now
          </button>
        </div>
      }
    >
      {running ? (
        <div className="mt-4 rounded-lg border border-line bg-surface px-3 py-2.5" role="status" aria-live="polite">
          <p className="text-[12.5px] text-ink">
            {status.kind === "restore" ? "Restoring" : "Backing up"}: {status.stage || "Starting"}…
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${status.steps ? Math.max(6, (status.step / status.steps) * 100) : 6}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-ink-faint">
            {status.step ? `Step ${status.step} of ${status.steps}` : "Starting"}
            {status.bytes > 0 ? ` · ${humanSize(status.bytes)} written` : ""}
            {restoring ? " · the app will pause for a moment while your data is swapped" : ""}
          </p>
        </div>
      ) : status.state === "done" || status.state === "error" ? (
        <p
          className={cn(
            "mt-4 rounded-lg border px-3 py-2 text-[12.5px]",
            status.state === "error" ? "border-amber/25 bg-amber-soft text-amber" : "border-line bg-surface text-ink-soft",
          )}
        >
          {status.state === "error" ? "Failed: " : status.kind === "restore" ? "Restored. " : "Done. "}
          {status.message}
          {status.automatic ? " (weekly backup)" : ""}
        </p>
      ) : null}

      {problem ? (
        <p className="mt-3 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">{problem}</p>
      ) : null}

      <AutoSaveForm action={saveBackupSettingsAction} className="mt-4 space-y-4">
        <div>
          <label htmlFor="backup_folder" className={labelClass}>
            Back up to this folder
          </label>
          <input
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            id="backup_folder"
            name="folder"
            type="text"
            defaultValue={folder || defaultFolder}
            data-server={folder || defaultFolder}
            data-commit="blur"
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px]")}
          />
          <p className="mt-1 text-[11px] text-ink-faint">
            Currently <span className="font-mono">{effectiveFolder}</span>. Leave it as it is, or give the full path of
            any folder, such as one in iCloud Drive.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <Choice name="auto" checked={auto} tip="Back up by itself once a week while the app is open. Off unless you turn it on">
            Back up automatically each week
          </Choice>
          <div className="w-28">
            <label htmlFor="backup_keep" className={labelClass}>
              Keep the last
            </label>
            <input
              id="backup_keep"
              name="keep"
              type="number"
              min={1}
              max={100}
              defaultValue={keep}
              data-server={String(keep)}
              data-commit="blur"
              className={cn(inputClass, "mt-1.5")}
            />
          </div>
        </div>
      </AutoSaveForm>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-[12.5px] font-semibold text-ink">Your backups</h3>
        {files.length === 0 ? (
          <p className="mt-2 text-[12px] text-ink-faint">None yet. Press Back up now to make the first.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {files.map((file) => (
              <li key={`${file.kind}-${file.name}`} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="min-w-0">
                    <span className="break-all font-mono text-[11.5px] text-ink-soft">{file.name}</span>
                    {file.kind === "safety" ? (
                      <span className="ml-2 text-[11px] text-ink-faint">safety copy from before a restore</span>
                    ) : null}
                    <div className="text-[11px] text-ink-faint">
                      {humanSize(file.size)} · {file.modified}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-tip="Replace everything in the app with this backup. You are asked to confirm first"
                    disabled={running || pending}
                    onClick={() => setConfirming(confirming === file.name ? null : file.name)}
                    className={buttonClass}
                  >
                    Restore…
                  </button>
                </div>
                {confirming === file.name ? (
                  <ConfirmRestore label={file.name} busy={pending} onConfirm={() => begin(() => startRestoreAction(file.name))} onCancel={() => setConfirming(null)} />
                ) : null}
              </li>
            ))}
          </ul>
        )}

        <details className="mt-3 text-[12px] text-ink-soft">
          <summary className="cursor-pointer text-ink-faint">Restore from a backup file somewhere else</summary>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <input
              spellCheck={false}
              type="text"
              value={typedPath}
              onChange={(event) => setTypedPath(event.target.value)}
              placeholder="/full/path/to/total-submission-backup-….tar.gz"
              aria-label="Full path of a backup file"
              className={cn(inputClass, "min-w-64 flex-1 font-mono text-[11.5px]")}
            />
            <button
              type="button"
              disabled={!typedPath.trim() || running || pending}
              onClick={() => setConfirming("__typed")}
              className={buttonClass}
            >
              Restore…
            </button>
          </div>
          {confirming === "__typed" ? (
            <ConfirmRestore
              label={typedPath.trim()}
              busy={pending}
              onConfirm={() => begin(() => startRestoreAction(typedPath))}
              onCancel={() => setConfirming(null)}
            />
          ) : null}
        </details>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-ink-faint">{nightly}</p>
    </SettingsCard>
  );
}

function ConfirmRestore({
  label,
  busy,
  onConfirm,
  onCancel,
}: {
  label: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="mt-2 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2.5 text-[12px] text-ink-soft">
      <p>
        This replaces <strong className="text-ink">everything in the app</strong> (projects, applications, notes, answers,
        settings and files) with what was in <span className="break-all font-mono text-[11.5px]">{label}</span>. Anything
        you have added since that backup will be gone from the app.
      </p>
      <p className="mt-1">
        Your current data is saved first as a safety copy, listed below, so a restore can be undone the same way.
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy} onClick={onConfirm} className={primaryButtonClass}>
          Replace my data with this backup
        </button>
        <button type="button" onClick={onCancel} className={buttonClass}>
          Cancel
        </button>
      </div>
    </div>
  );
}
