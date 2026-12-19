import { CelebrationTry } from "@/components/celebration-try";
import { CELEBRATION_KEY, SOUND_KEY, settingOn } from "@/lib/celebrate";
import { saveCelebrationAction } from "@/server/actions";
import { getSetting } from "@/server/settings";

/** Settings → Celebration: the tick and bell when you mark an application submitted. */
export function CelebrationSection() {
  const sound = settingOn(getSetting(SOUND_KEY, "true"));
  const animation = settingOn(getSetting(CELEBRATION_KEY, "true"));

  return (
    <section className="card p-5" data-section="celebration">
      <h2 className="font-serif text-sm font-semibold text-ink">Celebration</h2>
      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
        A small tick, a few sparks and two soft bell notes when you mark an application as submitted. It only
        happens when you do that yourself, never when the app loads, syncs or imports. The sound is quiet and follows
        your computer&apos;s volume, so it stays silent when the Mac is muted. With Reduce Motion on in macOS you get a
        calm fading tick instead of the sparks. Kept per computer.
      </p>
      <form action={saveCelebrationAction} className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-[13px] text-ink">
        <label className="flex items-center gap-2" data-tip="Two soft bell notes">
          <input type="checkbox" name="sound" defaultChecked={sound} /> Sound
        </label>
        <label className="flex items-center gap-2" data-tip="The tick and sparks">
          <input type="checkbox" name="celebration" defaultChecked={animation} /> Celebration
        </label>
        <button
          type="submit"
          className="rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
        >
          Save
        </button>
        <CelebrationTry />
      </form>
    </section>
  );
}
