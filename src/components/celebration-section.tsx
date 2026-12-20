import { AutoSaveForm } from "@/components/auto-save-form";
import { CelebrationTry } from "@/components/celebration-try";
import { Choice, SettingsCard } from "@/components/settings-ui";
import { CELEBRATION_KEY, SOUND_KEY, settingOn } from "@/lib/celebrate";
import { saveCelebrationAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

/** Settings → Celebration: the tick and bell when you mark an application submitted. */
export function CelebrationSection() {
  const sound = settingOn(getSetting(SOUND_KEY, "true"));
  const animation = settingOn(getSetting(CELEBRATION_KEY, "true"));

  return (
    <SettingsCard
      title="Celebration"
      section="apply"
      blurb="A small tick, a few sparks and two soft bell notes when you mark an application as submitted. It only happens when you do that yourself, never when the app loads, syncs or imports. The sound is quiet and follows your computer's volume, so it stays silent when the Mac is muted. With Reduce Motion on in macOS you get a calm fading tick instead of the sparks. Kept per computer."
    >
      <AutoSaveForm action={saveCelebrationAction} className="mt-4 flex flex-wrap items-center gap-2">
        <Choice name="sound" checked={sound} tip="Two soft bell notes">
          Sound
        </Choice>
        <Choice name="celebration" checked={animation} tip="The tick and sparks">
          Celebration
        </Choice>
        <CelebrationTry />
      </AutoSaveForm>
    </SettingsCard>
  );
}
