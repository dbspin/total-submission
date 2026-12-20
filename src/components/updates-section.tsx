import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, SettingsCard } from "@/components/settings-ui";
import { saveUpdateSettingsAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

/**
 * Settings → Updates. The Mac app asks GitHub's public releases page about
 * once a week whether a newer build exists. It only tells you (an "Install
 * Update" item in the Total Submission menu, and a notification if those are
 * on); installing is always your choice. Check for Updates in that menu works
 * whatever this says.
 */
export function UpdatesSection() {
  const autoCheck = getSetting("updates.auto_check", "true") !== "false";
  return (
    <SettingsCard
      title="Updates"
      blurb="Quiet: you get an Install Update item in the Total Submission menu, plus one notification if Mac notifications are on. Nothing installs until you choose it, and your data is never touched. Only the public release list on GitHub is asked; nothing about you is sent. Check for Updates in the Total Submission menu works either way."
    >
      <AutoSaveForm action={saveUpdateSettingsAction} className="mt-4">
        <Choice name="auto_check" checked={autoCheck}>
          Look for a new version about once a week
        </Choice>
      </AutoSaveForm>
    </SettingsCard>
  );
}
