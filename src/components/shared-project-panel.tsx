import { Users } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import {
  resolveSharedConflictAction,
  startSharingAction,
  stopSharingAction,
  syncSharedNowAction,
} from "@/server/actions";
import {
  lastSpaceResult,
  openConflicts,
  spaceForProject,
  suggestedSharedFolder,
} from "@/server/shared/space";
import { cn } from "@/lib/utils";
import { buttonClass, inputClass, labelClass, primaryButtonClass } from "@/components/settings-ui";

function when(value: string | number): string {
  return fmtDate(new Date(value), getFormatPrefs(), {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Project page → share this project with someone else, see who is in, and settle clashes. */
export function SharedProjectPanel({
  projectId,
  title,
  message,
  kind = "project",
}: {
  projectId: string;
  title: string;
  message?: string;
  kind?: "project" | "application";
}) {
  const noun = kind === "application" ? "application" : "project";
  const space = spaceForProject(projectId);
  const result = space ? lastSpaceResult(space.id) : null;
  const conflicts = space ? openConflicts(space.id) : [];

  return (
    <section id="shared" className="card p-4">
      <h2 className="flex items-center gap-1.5 font-serif text-sm font-semibold text-ink">
        <Users className="size-3.5" /> {space ? `Shared ${noun}` : `Share this ${noun}`}
      </h2>

      {message ? (
        <p className="mt-2 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">{message}</p>
      ) : null}

      {!space ? (
        <>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            {kind === "application"
              ? "Work on this application with someone else, whether or not it belongs to a project. Pick a new, empty folder inside iCloud Drive or Dropbox. The application, its checklist, answers and attached files are kept in it; nothing else on this Mac is."
              : "Work on this project with someone else. Pick a new, empty folder inside iCloud Drive or Dropbox. The project, its submissions, applications with their checklists and answers, notes and attached files are kept in it; nothing else on this Mac is."}{" "}
            Then share that folder with the other person in Finder and send them the link. They join from Settings.
          </p>
          <form action={startSharingAction} className="mt-3 space-y-2">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
            <label htmlFor="share_folder" className={labelClass}>
              Folder
            </label>
            <input
              id="share_folder"
              name="folder"
              type="text"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              defaultValue={suggestedSharedFolder(title)}
              className={cn(inputClass, "font-mono text-[11.5px]")}
            />
            <button type="submit" data-tip="Create the folder and start keeping this project in it" className={primaryButtonClass}>
              Start sharing
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="mt-1 break-all font-mono text-[11px] text-ink-faint">{space.folder}</p>

          {conflicts.length > 0 ? (
            <div className="mt-3 space-y-3">
              <p className="rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[12.5px] text-amber">
                {conflicts.length === 1 ? "One thing was" : `${conflicts.length} things were`} changed by you and
                by someone else. Nothing was overwritten. Choose which to keep.
              </p>
              {conflicts.map((conflict) => (
                <div key={conflict.id} className="space-y-2 rounded-lg border border-line p-3">
                  <p className="text-[12.5px] text-ink">
                    <span className="font-medium">{conflict.label}</span>
                    <span className="text-ink-faint"> · {conflict.kind}, changed by {conflict.member} at {when(conflict.at)}</span>
                  </p>
                  <dl className="space-y-1.5 text-[12px]">
                    {conflict.fields.map((field) => (
                      <div key={field.name} className="grid gap-1 sm:grid-cols-[110px_1fr_1fr]">
                        <dt className="text-ink-faint">{field.name.replace(/_/g, " ")}</dt>
                        <dd className="whitespace-pre-wrap break-words text-ink-soft">
                          <span className="text-[10.5px] uppercase tracking-wide text-ink-faint">Yours </span>
                          {field.mine}
                        </dd>
                        <dd className="whitespace-pre-wrap break-words text-ink-soft">
                          <span className="text-[10.5px] uppercase tracking-wide text-ink-faint">{conflict.member} </span>
                          {field.theirs}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <form action={resolveSharedConflictAction} className="flex gap-2">
                    <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
                    <input type="hidden" name="conflict_id" value={conflict.id} />
                    <button type="submit" name="choice" value="mine" data-tip="Keep what you wrote. They get it on their next sync" className={buttonClass}>
                      Keep mine
                    </button>
                    <button type="submit" name="choice" value="theirs" data-tip="Replace your version with theirs" className={buttonClass}>
                      Use theirs
                    </button>
                  </form>
                </div>
              ))}
            </div>
          ) : null}

          {result ? (
            <div className="mt-3 border-t border-line pt-3 text-[12px]">
              <p className={result.ok ? "text-ink-soft" : "text-danger"}>
                Last sync {when(result.at)}: {result.message}
              </p>
              {result.members.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {result.members.map((member) => (
                    <li key={member.id} className="flex items-center justify-between gap-3 text-[11.5px]">
                      <span className="text-ink">{member.name}</span>
                      <span className={member.error ? "text-danger" : "text-ink-faint"}>
                        {member.error ?? `last wrote ${when(member.writtenAt)}`}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 flex gap-2">
            <form action={syncSharedNowAction}>
              <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
              <button type="submit" data-tip="Swap changes now instead of waiting up to two minutes" className={buttonClass}>
                Sync now
              </button>
            </form>
            <form action={stopSharingAction}>
              <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
              <button type="submit" data-tip="Stop sharing from this Mac. Nothing is deleted here or in the folder" className={buttonClass}>
                Stop sharing
              </button>
            </form>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            To add someone, share the folder above with them in Finder (iCloud Drive or Dropbox: Share →
            Share Folder). They paste its location or link in Settings → Join a shared project.
          </p>
        </>
      )}
    </section>
  );
}
