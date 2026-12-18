import Link from "next/link";

import { cn } from "@/lib/utils";
import { saveEventSettingsAction } from "@/server/actions";
import { EVENT_KINDS, type EventKind } from "@/server/db/schema";
import { loadEventPrefs } from "@/server/events/score";
import { getSettings } from "@/server/settings";

const KIND_LABELS: Record<EventKind, string> = {
  film: "Film",
  music: "Music",
  theatre: "Stage (theatre, dance, comedy)",
  art: "Art, galleries and places",
  words: "Words and talks",
  family: "Family and kids",
  festive: "Markets, Christmas and festive",
  other: "Uncategorised",
};

const SCORE_BANDS = [20, 30, 40, 50, 60, 70];

const inputClass =
  "block w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none";

const labelClass = "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";

/** Settings → Events: what the Events tab leaves out and what counts as a pick. */
export function EventsSection() {
  const settings = getSettings();
  const prefs = loadEventPrefs();
  const enabled = settings["events.enabled"] !== "false";

  return (
    <section className="card p-5 lg:col-span-2" data-section="events">
      <h2 className="font-serif text-sm font-semibold text-ink">Events</h2>
      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
        What the <Link href="/events" className="underline">Events</Link> tab shows. Every event gets a
        score: fine art and underground culture, free and cheap entry, and art-focused listings push it up;
        arenas, musicals and tourist fare pull it down. Picks are the events at or above your threshold.
      </p>

      <form action={saveEventSettingsAction} className="mt-5 space-y-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <p className={labelClass}>Hide these kinds completely</p>
            <div className="mt-2 space-y-1.5">
              {EVENT_KINDS.map((kind) => (
                <label key={kind} className="flex items-center gap-2 text-[13px] text-ink">
                  <input
                    type="checkbox"
                    name={`hide_${kind}`}
                    defaultChecked={prefs.hiddenKinds.has(kind)}
                    className="size-3.5 accent-[var(--color-pink)]"
                  />
                  {KIND_LABELS[kind]}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="events_min_score" className={labelClass}>
                Picks score at least
              </label>
              <select
                id="events_min_score"
                name="min_score"
                defaultValue={String(prefs.minScore)}
                className={cn(inputClass, "mt-1.5")}
              >
                {SCORE_BANDS.map((band) => (
                  <option key={band} value={band}>
                    {band} or higher
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="events_max_price" className={labelClass}>
                Cheap means at most ({prefs.symbol})
              </label>
              <input
                id="events_max_price"
                name="max_price"
                type="number"
                min={0}
                max={200}
                defaultValue={prefs.maxPrice}
                className={cn(inputClass, "mt-1.5")}
              />
            </div>
            <label className="flex items-center gap-2 pt-1 text-[13px] text-ink">
              <input
                type="checkbox"
                name="events_enabled"
                defaultChecked={enabled}
                className="size-3.5 accent-[var(--color-pink)]"
              />
              Check the listings automatically, twice a day
            </label>
          </div>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="events_extra_terms" className={labelClass}>
              Boost events that mention
            </label>
            <textarea
              id="events_extra_terms"
              name="extra_terms"
              rows={2}
              defaultValue={settings["events.extra_terms"] ?? ""}
              placeholder="e.g. artist film, sound installation, Kunsthalle"
              className={cn(inputClass, "mt-1.5 font-mono text-[11.5px] leading-relaxed")}
            />
          </div>
          <div>
            <label htmlFor="events_mute_terms" className={labelClass}>
              Never a pick when it mentions
            </label>
            <textarea
              id="events_mute_terms"
              name="mute_terms"
              rows={2}
              defaultValue={settings["events.mute_terms"] ?? ""}
              placeholder="e.g. tribute, bingo, brunch"
              className={cn(inputClass, "mt-1.5 font-mono text-[11.5px] leading-relaxed")}
            />
          </div>
        </div>
        <p className="-mt-3 text-[11.5px] text-ink-faint">Comma-separated, whole words, any language.</p>

        <button
          type="submit"
          className="rounded-md bg-pink px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:brightness-95"
        >
          Save and re-score
        </button>
      </form>
    </section>
  );
}
