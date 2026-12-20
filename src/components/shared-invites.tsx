import { Users } from "lucide-react";

import { joinSharedProjectAction } from "@/server/actions";
import { pendingInvites } from "@/server/shared/space";
import { primaryButtonClass } from "@/components/settings-ui";

/**
 * "Someone shared this with you" banner. The app looks in iCloud Drive and
 * Dropbox for shared folders it hasn't joined, so accepting the invitation in
 * Finder is the only step before one click here.
 */
export function SharedInvites({ message, back }: { message?: string; back: "/projects" | "/settings" }) {
  const invites = pendingInvites();
  if (invites.length === 0 && !message) return null;
  return (
    <section className="card space-y-2 p-4" aria-label="Shared with you">
      {message ? <p className="text-[12.5px] text-ink-soft">{message}</p> : null}
      {invites.map((invite) => (
        <form key={invite.folder} action={joinSharedProjectAction} className="flex flex-wrap items-center justify-between gap-3">
          <input type="hidden" name="folder" value={invite.folder} />
          <input type="hidden" name="back" value={back} />
          <p className="flex items-center gap-1.5 text-[13px] text-ink">
            <Users className="size-3.5" /> &ldquo;{invite.name}&rdquo; was shared with you.
          </p>
          <button type="submit" data-tip="Add it to this app. It then keeps itself up to date" className={primaryButtonClass}>
            Join
          </button>
        </form>
      ))}
    </section>
  );
}
