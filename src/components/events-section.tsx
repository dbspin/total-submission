import Link from "next/link";

import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, inputClass, labelClass } from "@/components/settings-ui";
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

/** Settings → Events: what the Events page leaves out and what counts as a pick. */
export function EventsSection() {
  const settings = getSettings();
  const prefs = loadEventPrefs();
  const enabled = settings["events.enabled"] !== "false";

  return (
    <section id="events" className="card scroll-mt-24 p-5 lg:col-span-2" data-section="events">
      <h2 className="font-serif text-sm font-semibold text-ink">Events</h2>
      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
        What the <Link href="/events" className="underline">Events</Link> page (the calendar icon at the top) shows. Every event gets a
        score: fine art and underground culture, free and cheap entry, and art-focused listings push it up;
        arenas, musicals and tourist fare pull it down. Picks are the events at or above your threshold.
      </p>

      <AutoSaveForm action={saveEventSettingsAction} className="mt-5 space-y-5">
        <ChoiceGroup legend="Hide these kinds completely">
          {EVENT_KINDS.map((kind) => (
            <Choice key={kind} name={`hide_${kind}`} checked={prefs.hiddenKinds.has(kind)}>
              {KIND_LABELS[kind]}
            </Choice>
          ))}
        </ChoiceGroup>

        <ChoiceGroup legend="Picks score at least">
          {SCORE_BANDS.map((band) => (
            <Choice key={band} type="radio" name="min_score" value={String(band)} checked={prefs.minScore === band}>
              {band}
            </Choice>
          ))}
        </ChoiceGroup>

        <div className="flex flex-wrap items-end gap-4">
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
              data-server={String(prefs.maxPrice)}
              className={cn(inputClass, "mt-1.5 max-w-32")}
            />
          </div>
          <Choice name="events_enabled" checked={enabled}>
            Check the listings automatically, twice a day
          </Choice>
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
              data-server={settings["events.extra_terms"] ?? ""}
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
              data-server={settings["events.mute_terms"] ?? ""}
              placeholder="e.g. tribute, bingo, brunch"
              className={cn(inputClass, "mt-1.5 font-mono text-[11.5px] leading-relaxed")}
            />
          </div>
        </div>
        <p className="-mt-3 text-[11.5px] text-ink-faint">Comma-separated, whole words, any language.</p>
      </AutoSaveForm>
    </section>
  );
}
