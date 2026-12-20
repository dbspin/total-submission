import { ExternalLink } from "lucide-react";

import { cn } from "@/lib/utils";
import { joinSharedProjectAction, restoreInviteAction } from "@/server/actions";
import { findSpaceFolders, isDismissedInvite, listSpaces, pendingInvites } from "@/server/shared/space";
import { JoinByCodeForm } from "@/components/join-by-code-form";
import { OpenUpdateButton } from "@/components/open-update-button";
import { buttonClass, inputClass, labelClass, primaryButtonClass } from "@/components/settings-ui";

/**
 * Settings → join a project someone shared with you. The other person shares
 * a folder; you paste its location (or its web link, which only guides you to
 * the folder) and the project appears in Projects.
 */
export function SharedJoinSection({ params }: { params: { shared?: string; shared_link?: string } }) {
  const spaces = listSpaces();
  // Folders already on this Mac that hold a shared project: accepting the invitation is the only step before Join.
  const nearby = params.shared_link ? findSpaceFolders() : pendingInvites();

  return (
    <section id="shared" className="card p-5 lg:col-span-2">
      <h2 className="font-serif text-sm font-semibold text-ink">Join a shared project or application</h2>
      <p className="mt-1 max-w-xl text-[11.5px] leading-relaxed text-ink-faint">
        When someone shares a project or application with you, accept their iCloud Drive or Dropbox invitation. It
        shows up here, and in Projects, with a Join button. Only that one project travels. No server, and your
        database never leaves this Mac.
      </p>

      <div className="mt-3 space-y-1.5">
        <p className="text-[12px] text-ink-soft">Someone sent you a share code (it starts TS-)? Paste it here.</p>
        <JoinByCodeForm back="/settings" />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-ink-soft">
        <OpenUpdateButton label="I was sent an update file" />
        <span>Someone sent you a .tsshare file? Open it here, or double-click it.</span>
      </div>

      {params.shared ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          {params.shared}
        </p>
      ) : null}

      {params.shared_link ? (
        <div className="mt-3 space-y-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-[12.5px] text-ink-soft">
          <p>
            1. Open the link and accept the folder. 2. Wait for it to appear in Finder. 3. Pick it below, or
            paste its location above.
          </p>
          <a
            href={params.shared_link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-ink underline underline-offset-2"
          >
            <ExternalLink className="size-3.5" /> Open the link
          </a>
        </div>
      ) : null}

      {nearby.length === 0 && !params.shared_link ? (
        <p className="mt-3 text-[12px] text-ink-faint">Nothing waiting. Once you accept an invitation it appears here within a minute.</p>
      ) : null}

      <details className="mt-3" open={Boolean(params.shared_link)}>
      <summary className="cursor-pointer text-[11.5px] text-ink-faint">It isn&rsquo;t showing? Paste the folder or its link</summary>
      <form action={joinSharedProjectAction} className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-[2]">
          <label htmlFor="shared_folder" className={labelClass}>
            Shared folder location, or its link
          </label>
          <input
            id="shared_folder"
            name="folder"
            type="text"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="off"
            placeholder="/Users/you/Library/Mobile Documents/…  or  https://www.icloud.com/…"
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px]")}
          />
        </div>
        <button
          type="submit"
          data-tip="Join the project in this folder. You can also drag the folder from Finder onto the box"
          className={primaryButtonClass}
        >
          Join
        </button>
      </form>
      </details>

      {nearby.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {nearby.map((found) => (
            <li key={found.folder} className="flex items-center justify-between gap-3 text-[12px]">
              <span className="min-w-0">
                <span className="text-ink">{found.name}</span>
                <span className="ml-2 break-all font-mono text-[11px] text-ink-faint">{found.folder}</span>
              </span>
              <span className="flex items-center gap-2">
                {isDismissedInvite(found.folder) ? (
                  <form action={restoreInviteAction}>
                    <input type="hidden" name="folder" value={found.folder} />
                    <button
                      type="submit"
                      data-tip="You said not now. Show it in the Projects banner again"
                      className={buttonClass}
                    >
                      Show again
                    </button>
                  </form>
                ) : null}
                <form action={joinSharedProjectAction}>
                  <input type="hidden" name="folder" value={found.folder} />
                  <button type="submit" className={buttonClass}>
                    Join this one
                  </button>
                </form>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {spaces.length > 0 ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className={labelClass}>Shared from this Mac</p>
          <ul className="mt-2 space-y-1 text-[12px]">
            {spaces.map((space) => (
              <li key={space.id} className="flex flex-wrap items-baseline justify-between gap-3">
                <a href={`/projects/${space.projectId}#shared`} className="text-ink underline underline-offset-2">
                  {space.name}
                </a>
                <span className="break-all font-mono text-[11px] text-ink-faint">{space.folder}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
