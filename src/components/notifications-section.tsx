import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, SettingsCard } from "@/components/settings-ui";
import { saveNotificationSettingsAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

/** Settings → Notifications: whether the Mac shows them, and how they are bundled. */
export function NotificationsSection() {
  const desktop = getSetting("notifications.desktop", "false") === "true";
  const frequency = getSetting("notifications.frequency", "hourly") === "daily" ? "daily" : "hourly";

  return (
    <SettingsCard
      title="Notifications"
      section="inbox"
      blurb="Everything is listed under the bell in the app either way. Turn on Mac notifications to also get them on screen, gathered into one rather than one for each."
    >
      <AutoSaveForm action={saveNotificationSettingsAction} className="mt-4 space-y-4">
        <Choice name="desktop" checked={desktop} tip="Off unless you turn it on">
          Show Mac notifications
        </Choice>
        <ChoiceGroup legend="When they are on, send">
          <Choice
            type="radio"
            name="frequency"
            value="hourly"
            checked={frequency === "hourly"}
            tip="Whatever has arrived, a few minutes later, and never more than once an hour"
          >
            At most one an hour
          </Choice>
          <Choice
            type="radio"
            name="frequency"
            value="daily"
            checked={frequency === "daily"}
            tip="One summary a day, from 9 in the morning. The Focus nudge waits for it too"
          >
            One a day, from 9am
          </Choice>
        </ChoiceGroup>
      </AutoSaveForm>
    </SettingsCard>
  );
}
