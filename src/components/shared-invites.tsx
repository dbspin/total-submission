import { Users } from "lucide-react";

import { dismissInviteAction, joinSharedProjectAction } from "@/server/actions";
import { bannerInvites } from "@/server/shared/space";
import { buttonClass, primaryButtonClass } from "@/components/settings-ui";

/**
 * "Someone shared this with you" banner. The app looks in iCloud Drive and
 * Dropbox for shared folders it hasn't joined, so accepting the invitation in
 * Finder is the only step before one click here.
 */
export function SharedInvites({ message, back }: { message?: string; back: "/projects" | "/settings" }) {
  const invites = bannerInvites();
  if (invites.length === 0 && !message) return null;
  return (
    <section className="card space-y-2 p-4" aria-label="Shared with you">
      {message ? <p className="text-[12.5px] text-ink-soft">{message}</p> : null}
      {invites.map((invite) => (
        <div key={invite.folder} className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-[13px] text-ink">
            <Users className="size-3.5" /> &ldquo;{invite.name}&rdquo; was shared with you.
          </p>
          <div className="flex items-center gap-2">
            <form action={dismissInviteAction}>
              <input type="hidden" name="folder" value={invite.folder} />
              <button
                type="submit"
                data-tip="Hide this for now. It stays listed in Settings → Join a shared project if you change your mind"
                className={buttonClass}
              >
                Not now
              </button>
            </form>
            <form action={joinSharedProjectAction}>
              <input type="hidden" name="folder" value={invite.folder} />
              <input type="hidden" name="back" value={back} />
              <button type="submit" data-tip="Add it to this app. It then keeps itself up to date" className={primaryButtonClass}>
                Join
              </button>
            </form>
          </div>
        </div>
      ))}
    </section>
  );
}
