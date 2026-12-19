import { saveUpdateSettingsAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

/**
 * Settings → Updates. The Mac app asks GitHub's public releases page about
 * once a week whether a newer build exists. It only tells you (a notification
 * and an "Install Update" item in the Total Submission menu); installing is
 * always your choice. Check for Updates in that menu works whatever this says.
 */
export function UpdatesSection() {
  const autoCheck = getSetting("updates.auto_check", "true") !== "false";
  return (
    <section className="card p-5">
      <h2 className="font-serif text-sm font-semibold text-ink">Updates</h2>
      <form action={saveUpdateSettingsAction} className="mt-3 space-y-3">
        <label className="flex items-start gap-2 text-[13px] text-ink">
          <input
            type="checkbox"
            name="auto_check"
            defaultChecked={autoCheck}
            className="mt-0.5 size-3.5 accent-[var(--color-accent)]"
          />
          <span>
            Look for a new version about once a week
            <span className="mt-0.5 block text-[12px] leading-relaxed text-ink-faint">
              Quiet: you get one notification and an Install Update item in the Total Submission menu. Nothing
              installs until you choose it, and your data is never touched. Only the public release
              list on GitHub is asked; nothing about you is sent. Check for Updates in the Total Submission
              menu works either way.
            </span>
          </span>
        </label>
        <button
          type="submit"
          className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
        >
          Save
        </button>
      </form>
    </section>
  );
}
