import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Star } from "lucide-react";

import { OriginalPreview } from "@/components/original-preview";
import { fmtDate } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { toggleEventStarAction } from "@/server/actions";
import { getFormatPrefs } from "@/server/format";
import { placesWithEventFeeds } from "@/server/places/store";
import { getEvent } from "@/server/queries";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<string, string> = {
  film: "Film",
  music: "Music",
  theatre: "Stage",
  art: "Art & places",
  words: "Words & talks",
  family: "Family",
  festive: "Markets & festive",
  other: "Other",
};

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEvent(id);
  if (!event) notFound();

  const fmt = getFormatPrefs();
  const place = placesWithEventFeeds().find((entry) => entry.id === event.city);
  const cityName = event.city === "dublin" ? "Dublin" : event.city === "berlin" ? "Berlin" : (place?.name ?? event.city);
  const zone =
    event.city === "dublin"
      ? "Europe/Dublin"
      : event.city === "berlin"
        ? "Europe/Berlin"
        : (place?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);

  const dayFormat: Intl.DateTimeFormatOptions = {
    timeZone: zone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  };
  const clock = (date: Date) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);

  let when: string | null = null;
  if (event.startsAt) {
    when = fmtDate(event.startsAt, fmt, dayFormat);
    if (!event.allDay) when += ` · ${clock(event.startsAt)}`;
    if (event.endsAt) {
      const sameDay = fmtDate(event.endsAt, fmt, dayFormat) === fmtDate(event.startsAt, fmt, dayFormat);
      when += sameDay
        ? event.allDay
          ? ""
          : ` to ${clock(event.endsAt)}`
        : ` until ${fmtDate(event.endsAt, fmt, { ...dayFormat, weekday: undefined })}`;
    }
  } else if (event.dateText) {
    when = event.dateText;
  }

  const price = event.free
    ? "Free"
    : event.priceText
      ? event.priceText
      : event.priceMin !== null
        ? `From ${fmt.symbol}${event.priceMin}`
        : null;

  return (
    <div className="space-y-6">
      <Link
        href="/events"
        className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Events
      </Link>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <header className="space-y-2">
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink-faint">
              {[event.sourceName, cityName, event.kind !== "other" ? KIND_LABELS[event.kind] : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <h1 className="font-serif text-3xl leading-tight text-ink">{event.title}</h1>
            {event.venue ? <p className="text-sm text-ink-soft">{event.venue}</p> : null}
          </header>

          <section className="card space-y-4 p-5">
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[13px]">
              <dt className="text-ink-faint">When</dt>
              <dd className="text-ink">{when ?? "Date not given"}</dd>
              {event.venue ? (
                <>
                  <dt className="text-ink-faint">Where</dt>
                  <dd className="text-ink">
                    {event.venue}, {cityName}
                  </dd>
                </>
              ) : null}
              {price ? (
                <>
                  <dt className="text-ink-faint">Price</dt>
                  <dd className="text-ink">{price}</dd>
                </>
              ) : null}
              {event.categoryText ? (
                <>
                  <dt className="text-ink-faint">Listed as</dt>
                  <dd className="text-ink-soft">{event.categoryText}</dd>
                </>
              ) : null}
            </dl>
            {event.summary ? (
              <p className="border-t border-line pt-3 text-[14px] leading-relaxed text-ink">{event.summary}</p>
            ) : null}

            <OriginalPreview
              kind="event"
              id={event.id}
              url={event.url}
              openLabel="Open original"
              className="border-t border-line pt-4"
            />
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card flex items-start justify-between gap-4 p-4">
            <div>
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink-faint">
                Score {event.score}
              </h2>
              {event.scoreReasons.length > 0 ? (
                <ul className="mt-2 space-y-1 text-[12.5px] leading-relaxed text-ink-soft">
                  {event.scoreReasons.map((reason) => (
                    <li key={reason}>· {reason}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[12.5px] text-ink-soft">No signals either way.</p>
              )}
            </div>
            <form action={toggleEventStarAction}>
              <input type="hidden" name="id" value={event.id} />
              <button
                type="submit"
                data-tip={event.starred ? "Unstar" : "Star: keep this on your short list"}
                aria-pressed={event.starred}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12.5px] font-medium transition-colors",
                  event.starred
                    ? "border-amber/40 bg-amber-soft text-amber"
                    : "border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink",
                )}
              >
                <Star className={cn("size-3.5", event.starred && "fill-current")} />
                {event.starred ? "Starred" : "Star"}
              </button>
            </form>
          </section>

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Original page</h2>
            <a
              href={event.url}
              target="_blank"
              rel="noreferrer noopener"
              data-tip="Open the event's own page in your browser"
              className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-ink hover:underline"
            >
              Open original <ArrowUpRight className="size-3.5" />
            </a>
            {event.alsoSeenOn.length > 0 ? (
              <p className="mt-3 border-t border-line pt-2 text-[11.5px] leading-relaxed text-ink-faint">
                Also listed on {event.alsoSeenOn.length} other listing{event.alsoSeenOn.length === 1 ? "" : "s"}.
              </p>
            ) : null}
          </section>
        </aside>
      </div>
    </div>
  );
}
