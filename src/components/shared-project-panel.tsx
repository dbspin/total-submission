import { Download, Users } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import {
  resolveSharedConflictAction,
  revealSharedFolderAction,
  startSharingAction,
  startSharingMailboxAction,
  startSharingCodeAction,
  newShareCodeAction,
  stopSharingAction,
  syncSharedNowAction,
} from "@/server/actions";
import {
  lastSpaceResult,
  openConflicts,
  invitationText,
  isMailbox,
  shareProvider,
  spaceForProject,
} from "@/server/shared/space";
import { deviceIdentity } from "@/server/sync/engine";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/copy-button";
import { OpenUpdateButton } from "@/components/open-update-button";
import { inviteFor, peerStatus } from "@/server/shared/peer";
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
  const provider = shareProvider();
  const nobodyYet = space ? !result || result.members.length === 0 : false;
  const mailbox = space ? isMailbox(space) : false;
  const invite = space && mailbox ? inviteFor(space.id) : null;
  const direct = space && mailbox ? peerStatus(space.id) : null;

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
              ? "Work on this application with someone else. Its checklist, answers and attached files are shared; nothing else on this Mac is."
              : "Work on this project with someone else. The project, its submissions, applications with their checklists and answers, notes and attached files are shared; nothing else on this Mac is."}{" "}
            {provider
              ? `One click makes a folder for it in ${provider.name} and shows you what to send.`
              : "Choose a folder that iCloud Drive or Dropbox keeps in step."}
          </p>
          <form action={startSharingCodeAction} className="mt-3 space-y-2">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
            <button
              type="submit"
              data-tip="Makes a one-time code. You send it, they paste it in their app, and the two apps connect directly: no folder, no account. Both apps need to be open"
              className={primaryButtonClass}
            >
              Share with a code
            </button>
          </form>
          <form action={startSharingAction} className="mt-2 space-y-2">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
            {provider ? null : (
              <>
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
                  placeholder="/Users/you/Dropbox/Shared project"
                  className={cn(inputClass, "font-mono text-[11.5px]")}
                />
              </>
            )}
            <button type="submit" data-tip="Make the folder and start sharing" className={buttonClass}>
              Share through an iCloud folder instead
            </button>
          </form>
          <form action={startSharingMailboxAction} className="mt-2 flex flex-wrap items-center gap-2">
            <input type="hidden" name="project_id" value={projectId} />
            <input type="hidden" name="kind" value={kind} />
            <button
              type="submit"
              data-tip="No folder and no account: you send a small file, they open it, and it works the other way too"
              className={buttonClass}
            >
              Share by update file instead
            </button>
            <OpenUpdateButton label="I was sent an update" />
          </form>
          {provider ? (
            <details className="mt-2 text-[11.5px] text-ink-faint">
              <summary className="cursor-pointer">Use a different folder</summary>
              <form action={startSharingAction} className="mt-2 flex gap-2">
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="kind" value={kind} />
                <input
                  name="folder"
                  type="text"
                  aria-label="Folder"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  placeholder="A new, empty folder inside iCloud Drive or Dropbox"
                  className={cn(inputClass, "font-mono text-[11.5px]")}
                />
                <button type="submit" className={buttonClass}>
                  Share
                </button>
              </form>
            </details>
          ) : null}
        </>
      ) : (
        <>
          {mailbox ? (
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
              No folder involved. Changes travel directly between the two apps when both are open, or as update files.
            </p>
          ) : (
            <p className="mt-1 break-all font-mono text-[11px] text-ink-faint">{space.folder}</p>
          )}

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

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href={`/api/share/update?space=${encodeURIComponent(space.id)}`}
              download
              data-tip="Makes a small file with your side of this. Send it by Messages, Mail or AirDrop; opening it merges it, and asks about anything you both changed"
              className={cn(mailbox ? primaryButtonClass : buttonClass, "inline-flex items-center gap-1.5")}
            >
              <Download className="size-3.5" /> Send update
            </a>
            <OpenUpdateButton label="Open an update" />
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
          {mailbox ? (
            <div className="mt-3 space-y-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
              {invite ? (
                <>
                  <p className="text-ink">
                    Send this code to the other person. They paste it under Projects → Have a share code (or Settings →
                    Join).
                  </p>
                  <p className="flex flex-wrap items-center gap-2">
                    <code className="rounded-md border border-line-strong bg-paper px-2 py-1 font-mono text-[13px] tracking-wide text-ink">
                      {invite.code}
                    </code>
                    <CopyButton text={invite.code} label="Copy the code" />
                  </p>
                  <p className="text-[11px] text-ink-faint">
                    It works once and for a day. Your app has to stay open and online while they join.
                  </p>
                </>
              ) : null}
              {direct?.paired ? (
                <p>
                  {direct.connected > 0
                    ? `Connected now${direct.lastExchangeAt ? `, last exchange ${when(direct.lastExchangeAt)}` : ""}. `
                    : "Paired. "}
                  Changes sync by themselves whenever both apps are open.
                </p>
              ) : !invite ? (
                <p>Not connected to anyone yet. Make a code to invite someone, or use an update file below.</p>
              ) : null}
              <form action={newShareCodeAction}>
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="kind" value={kind} />
                <button type="submit" data-tip="Make a fresh one-time code, for another person or if the first one wasn't used" className={buttonClass}>
                  {invite ? "Make a new code" : "Invite someone with a code"}
                </button>
              </form>
              <p className="text-[11px] text-ink-faint">
                No connection (strict network, or they are away)? Send an update file instead and they open it later.
              </p>
            </div>
          ) : (
          <details open={nobodyYet} className="mt-3 rounded-lg border border-line bg-surface px-3 py-2.5">
            <summary className="cursor-pointer text-[12.5px] font-medium text-ink">
              {nobodyYet ? "Next: invite the other person" : "Invite someone else"}
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-ink-soft">
              <li>
                Click <strong>Show folder</strong>. In Finder, right-click the folder, choose Share, then Share Folder
                (iCloud Drive) or Share (Dropbox). Pick Messages or Mail and the person.
              </li>
              <li>
                <strong>Copy the note</strong> below into that message so they know what to do.
              </li>
              <li>They accept, open Total Submission, and click Join on the banner in Projects. That is all.</li>
            </ol>
            <textarea
              readOnly
              rows={7}
              value={invitationText(title, deviceIdentity().name)}
              aria-label="Message to send"
              className={cn(inputClass, "mt-2 text-[12px]")}
            />
            <div className="mt-2 flex gap-2">
              <form action={revealSharedFolderAction}>
                <input type="hidden" name="project_id" value={projectId} />
                <input type="hidden" name="kind" value={kind} />
                <button type="submit" data-tip="Open the folder in Finder so you can share it" className={buttonClass}>
                  Show folder
                </button>
              </form>
              <CopyButton text={invitationText(title, deviceIdentity().name)} label="Copy the note" />
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              The app can&rsquo;t send the invitation itself: iCloud Drive and Dropbox only let you share a folder from
              Finder, with your own account.
            </p>
          </details>
          )}
        </>
      )}
    </section>
  );
}
