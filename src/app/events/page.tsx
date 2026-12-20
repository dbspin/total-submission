import Link from "next/link";
import { fmtDate, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { ChevronRight, RefreshCw, Star, Undo2, X } from "lucide-react";

import { EventPreviewRow } from "@/components/event-preview-row";
import { cn } from "@/lib/utils";
import { refreshEventsAction, setEventDismissedAction, toggleEventStarAction } from "@/server/actions";
import { EVENT_LINKS_OUT } from "@/server/db/seed-data";
import { AddPlaceShortcut } from "@/components/add-place-shortcut";
import { placesWithEventFeeds, placesWithEvents } from "@/server/places/store";
import { EVENT_KINDS, type EventCity, type EventKind } from "@/server/db/schema";
import { loadEventPrefs } from "@/server/events/score";
import {
  dismissedEventCount,
  eventCityCounts,
  eventListingHealth,
  listEvents,
  type EventListRow,
  type EventWhen,
} from "@/server/queries";

export const dynamic = "force-dynamic";

const CITY_LABELS: Record<string, string> = { dublin: "Dublin", berlin: "Berlin" };
const CITY_SHORT: Record<string, string> = { dublin: "DUB", berlin: "BER" };
const CITY_ZONES: Record<string, string> = { dublin: "Europe/Dublin", berlin: "Europe/Berlin" };

/** Adds the cities from My places (rebuilt on every request, so edits show at once). */
function registerPlaceCities(): Array<{ id: string; name: string }> {
  const added = placesWithEventFeeds().map((place) => {
    CITY_LABELS[place.id] = place.name;
    CITY_SHORT[place.id] = place.name.replace(/[^\p{L}]/gu, "").slice(0, 3).toUpperCase() || "—";
    CITY_ZONES[place.id] = place.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
    return { id: place.id, name: place.name };
  });
  return added;
}

const WHEN_LABELS: Array<[EventWhen, string]> = [
  ["today", "Today"],
  ["weekend", "This weekend"],
  ["week", "Next 7 days"],
  ["month", "Next 30 days"],
  ["all", "Everything"],
];

const KIND_LABELS: Record<EventKind, string> = {
  film: "Film",
  music: "Music",
  theatre: "Stage",
  art: "Art & places",
  words: "Words & talks",
  family: "Family",
  festive: "Markets & festive",
  other: "Other",
};

/** Each kind gets one of the app's signal colours, so a scan down the list reads by colour. */
const KIND_TONES: Record<EventKind, string> = {
  film: "bg-accent text-ink",
  music: "bg-cobalt text-white",
  theatre: "bg-sun text-ink",
  art: "bg-mint text-ink",
  words: "bg-pink text-ink",
  family: "bg-cobalt-soft text-ink",
  festive: "bg-danger-soft text-ink",
  other: "bg-surface-muted text-ink-soft",
};

function isCity(value: string | undefined): value is EventCity {
  return !!value && value in CITY_LABELS;
}

function isWhen(value: string | undefined): value is EventWhen {
  return WHEN_LABELS.some(([key]) => key === value);
}

function isKind(value: string | undefined): value is EventKind {
  return !!value && (EVENT_KINDS as readonly string[]).includes(value);
}

function dayKey(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    date,
  );
}

function clock(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(
    date,
  );
}

function shortDay(date: Date, timeZone: string, fmt: FormatPrefs): string {
  return fmtDate(date, fmt, { timeZone, day: "numeric", month: "short" });
}

type Group = { key: string; label: { weekday: string; day: string; month: string } | null; title: string; rows: EventListRow[] };

/**
 * Lays events out by day. A run that began before today (an exhibition, a
 * Christmas market) would otherwise fill every day, so it goes in "on now".
 */
function groupEvents(rows: EventListRow[], timeZone: string, now: Date, fmt: FormatPrefs): Group[] {
  const today = dayKey(now, timeZone);
  const onNow: EventListRow[] = [];
  const undated: EventListRow[] = [];
  const byDay = new Map<string, EventListRow[]>();

  for (const row of rows) {
    if (!row.startsAt) {
      undated.push(row);
      continue;
    }
    const zone = CITY_ZONES[row.city] ?? timeZone;
    const startKey = dayKey(row.startsAt, zone);
    if (startKey < today && row.endsAt) {
      onNow.push(row);
      continue;
    }
    const list = byDay.get(startKey) ?? [];
    list.push(row);
    byDay.set(startKey, list);
  }

  const groups: Group[] = [];
  if (onNow.length > 0) {
    onNow.sort((a, b) => (a.endsAt?.getTime() ?? 0) - (b.endsAt?.getTime() ?? 0));
    groups.push({ key: "on-now", label: null, title: "On now", rows: onNow });
  }
  for (const [key, list] of [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const date = list[0].startsAt!;
    const zone = CITY_ZONES[list[0].city] ?? timeZone;
    const weekday = fmtDate(date, fmt, { timeZone: zone, weekday: "short" });
    const day = fmtDate(date, fmt, { timeZone: zone, day: "numeric" });
    const month = fmtDate(date, fmt, { timeZone: zone, month: "short" });
    const title =
      key === today
        ? "Today"
        : fmtDate(date, fmt, { timeZone: zone, weekday: "long", day: "numeric", month: "long" });
    groups.push({ key, label: { weekday, day, month }, title, rows: list });
  }
  if (undated.length > 0) {
    groups.push({ key: "undated", label: null, title: "Date not given", rows: undated });
  }
  return groups;
}

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{
    city?: string;
    when?: string;
    kind?: string;
    free?: string;
    cheap?: string;
    starred?: string;
    dismissed?: string;
    all?: string;
    q?: string;
    places?: string;
  }>;
}) {
  const params = await searchParams;
  const placeCities = registerPlaceCities();
  const cityIds = ["dublin", "berlin", ...placeCities.map((entry) => entry.id)];
  const city: EventCity | "all" = isCity(params.city) ? params.city : "all";
  const when: EventWhen = isWhen(params.when) ? params.when : "month";
  const kind: EventKind | "all" = isKind(params.kind) ? params.kind : "all";
  const freeOnly = params.free === "1";
  const cheapOnly = params.cheap === "1";
  const starredOnly = params.starred === "1";
  const dismissedView = params.dismissed === "1";
  const showAll = params.all === "1" || dismissedView;
  const q = params.q?.trim() ?? "";

  const prefs = loadEventPrefs();
  const hiddenKinds = [...prefs.hiddenKinds];
  const minScore = showAll ? undefined : prefs.minScore;

  const now = new Date();
  const found = listEvents(
    {
      city,
      when,
      kind,
      freeOnly,
      cheapUnder: cheapOnly ? prefs.maxPrice : undefined,
      starredOnly,
      dismissedOnly: dismissedView,
      hiddenKinds,
      minScore,
    },
    now,
  );
  const needle = q.toLowerCase();
  const rows = needle
    ? found.filter((event) =>
        `${event.title} ${event.venue ?? ""} ${event.summary ?? ""} ${event.sourceName ?? ""}`
          .toLowerCase()
          .includes(needle),
      )
    : found;
  const counts = eventCityCounts(now, { hiddenKinds, minScore });
  const dismissedCount = dismissedEventCount(now);
  const listings = eventListingHealth();
  const timeZone = city === "all" ? CITY_ZONES.dublin : (CITY_ZONES[city] ?? CITY_ZONES.dublin);
  const fmt = getFormatPrefs();
  const groups = groupEvents(rows, timeZone, now, fmt);
  const neverChecked = listings.every((listing) => !listing.lastCheckedAt);

  const href = (next: {
    city?: EventCity | "all";
    when?: EventWhen;
    kind?: EventKind | "all";
    free?: boolean;
    cheap?: boolean;
    starred?: boolean;
    dismissed?: boolean;
    all?: boolean;
  }) => {
    const search = new URLSearchParams();
    const nextCity = next.city ?? city;
    if (nextCity !== "all") search.set("city", nextCity);
    const nextWhen = next.when ?? when;
    if (nextWhen !== "month") search.set("when", nextWhen);
    const nextKind = next.kind ?? kind;
    if (nextKind !== "all") search.set("kind", nextKind);
    if (next.free ?? freeOnly) search.set("free", "1");
    if (next.cheap ?? cheapOnly) search.set("cheap", "1");
    if (next.all ?? showAll) search.set("all", "1");
    if (next.starred ?? starredOnly) search.set("starred", "1");
    if (next.dismissed ?? dismissedView) search.set("dismissed", "1");
    if (q) search.set("q", q);
    const suffix = search.toString();
    return suffix ? `/events?${suffix}` : "/events";
  };

  const extraActive = [kind !== "all", freeOnly, cheapOnly, starredOnly, dismissedView].filter(Boolean).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="events" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Events</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">Out and about</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Fine art, underground and cheap nights out in {cityIds.map((id) => CITY_LABELS[id]).join(", ")} ·{" "}
            {showAll ? "everything" : "picks"}:{" "}
            {cityIds.map((id) => `${counts[id] ?? 0} in ${CITY_LABELS[id]}`).join(" · ")} · from{" "}
            {listings.filter((listing) => listing.enabled).length} listings, checked twice a day.
          </p>
        </div>
        <form action={refreshEventsAction}>
          <button
            data-tip="Read every event listing now (they're also read twice a day)"
            type="submit"
            className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            <RefreshCw className="size-3.5" /> Check listings
          </button>
        </form>
      </header>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip data-tip="Only the events that score well for your tastes" href={href({ all: false })} active={!showAll}>
            Picks
          </Chip>
          <Chip data-tip="Everything from every listing" href={href({ all: true })} active={showAll}>
            Every event
          </Chip>
          <span className="mx-1 h-4 w-px bg-line" />
          <Chip href={href({ city: "all" })} active={city === "all"}>
            {cityIds.length > 2 ? "Every city" : "Both cities"}{" "}
            <span className="text-ink-faint">{cityIds.reduce((sum, id) => sum + (counts[id] ?? 0), 0)}</span>
          </Chip>
          {cityIds.map((entry) => (
            <Chip key={entry} href={href({ city: entry })} active={city === entry}>
              {CITY_LABELS[entry]} <span className="text-ink-faint">{counts[entry] ?? 0}</span>
            </Chip>
          ))}
          <AddPlaceShortcut tab="/events" kind="events" notice={params.places} />
          <span className="mx-1 h-4 w-px bg-line" />
          {WHEN_LABELS.map(([key, label]) => (
            <Chip key={key} href={href({ when: key })} active={when === key}>
              {label}
            </Chip>
          ))}
        </div>

        <details className="group" open={extraActive > 0}>
          <summary
            data-tip="More ways to narrow the list"
            className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] text-ink-soft hover:border-line-strong hover:text-ink"
          >
            Filters{extraActive > 0 ? ` · ${extraActive} on` : ""}
          </summary>
          <div className="mt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip href={href({ kind: "all" })} active={kind === "all"} subtle>
              Every kind
            </Chip>
            {EVENT_KINDS.filter((entry) => entry !== "other" && !prefs.hiddenKinds.has(entry)).map((entry) => (
              <Chip key={entry} href={href({ kind: entry })} active={kind === entry} subtle>
                {KIND_LABELS[entry]}
              </Chip>
            ))}
            <span className="mx-1 h-4 w-px bg-line" />
            <Chip href={href({ free: !freeOnly })} active={freeOnly} subtle>
              Free
            </Chip>
            <Chip href={href({ cheap: !cheapOnly })} active={cheapOnly} subtle>
              Free or under {fmt.symbol}{prefs.maxPrice}
            </Chip>
            <Chip href={href({ starred: !starredOnly })} active={starredOnly} subtle>
              Starred
            </Chip>
            {dismissedCount > 0 || dismissedView ? (
              <Chip
                href={href({ dismissed: !dismissedView })}
                active={dismissedView}
                subtle
                data-tip="Events you dismissed on this computer. Each has a Restore button."
              >
                Dismissed{dismissedCount > 0 ? ` · ${dismissedCount}` : ""}
              </Chip>
            ) : null}
          </div>
          </div>
        </details>
      </div>

      {groups.length === 0 ? (
        <div className="card px-6 py-14 text-center">
          <p className="font-serif text-lg text-ink">
            {neverChecked
              ? "No listings read yet."
              : showAll
                ? "Nothing on for this view."
                : "No picks for this view."}
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            {neverChecked
              ? "The listings are read automatically a moment after the app starts. Press Check listings to read them now."
              : "Widen the dates, pick the other city, or clear the kind and price filters above."}
            {!neverChecked && !showAll ? (
              <>
                {" "}
                Or{" "}
                <Link href={href({ all: true })} className="underline hover:text-ink">
                  show every event
                </Link>
                , picks or not.
              </>
            ) : null}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.key} className="flex gap-4">
              <div className="w-16 shrink-0 pt-1">
                {group.label ? (
                  <div className="overflow-hidden rounded-md border-2 border-ink bg-surface text-center shadow-[3px_3px_0_0_var(--color-ink)]">
                    <div className="bg-ink py-0.5 font-mono text-[10px] font-bold uppercase tracking-widest text-paper">
                      {group.label.weekday}
                    </div>
                    <div className="readout text-2xl leading-8 text-ink">{group.label.day}</div>
                    <div className="pb-1 font-mono text-[10px] uppercase tracking-wider text-ink-soft">
                      {group.label.month}
                    </div>
                  </div>
                ) : (
                  <div className="grid h-[70px] place-items-center rounded-md border-2 border-ink bg-pink text-center font-mono text-[10px] font-bold whitespace-pre-line uppercase leading-tight tracking-widest text-ink shadow-[3px_3px_0_0_var(--color-ink)]">
                    {group.key === "on-now" ? "on\nnow" : "tbc"}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="mb-1.5 font-mono text-[12px] font-bold uppercase tracking-widest text-ink">
                  {group.title} <span className="font-normal text-ink-faint">· {group.rows.length}</span>
                </h2>
                <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                  {group.rows.map((event) => (
                    <EventRowItem
                      key={event.id}
                      event={event}
                      showCity={city === "all"}
                      onNow={group.key === "on-now"}
                      dismissedView={dismissedView}
                      fmt={fmt}
                    />
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}

      <section className="card space-y-3 px-5 py-4">
        <h2 className="font-mono text-[12px] font-bold uppercase tracking-widest text-ink">Where these come from</h2>
        <ul className="grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-cols-2">
          {listings.map((listing) => (
            <li key={listing.id} className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn(
                  "led size-2 shrink-0",
                  !listing.lastCheckedAt
                    ? "bg-line"
                    : listing.lastStatus === "error"
                      ? "bg-danger"
                      : listing.lastError
                        ? "bg-sun"
                        : "bg-mint",
                )}
              />
              <a href={listing.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
                {listing.name}
              </a>
              <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                {CITY_SHORT[listing.city]} · {listing.events}
              </span>
              {listing.lastError ? (
                <span className="truncate text-[11.5px] text-ink-faint" data-tip={listing.lastError}>
                  {listing.lastError}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="text-[12.5px] text-ink-soft">
          Browse by hand (their terms don&apos;t allow automated reading):{" "}
          {[
            ...EVENT_LINKS_OUT,
            // Links added under My places that have no feed to read.
            ...placesWithEvents().flatMap((place) =>
              place.links
                .filter((link) => link.kind === "events" && !link.feedUrl)
                .map((link) => ({ city: place.id, label: `${link.label} (${place.name})`, url: link.url })),
            ),
          ].map((link, index) => (
            <span key={link.url}>
              {index > 0 ? " · " : ""}
              <a href={link.url} target="_blank" rel="noreferrer" className="underline hover:text-ink">
                {link.label}
              </a>
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}

function EventRowItem({
  event,
  showCity,
  onNow,
  dismissedView,
  fmt,
}: {
  event: EventListRow;
  showCity: boolean;
  onNow: boolean;
  dismissedView: boolean;
  fmt: FormatPrefs;
}) {
  const zone = CITY_ZONES[event.city];
  const time = !event.startsAt
    ? "—"
    : onNow
      ? `to ${event.endsAt ? shortDay(event.endsAt, zone, fmt) : ""}`
      : event.allDay
        ? "all day"
        : clock(event.startsAt, zone);
  const runsUntil =
    !onNow && event.startsAt && event.endsAt && dayKey(event.endsAt, zone) !== dayKey(event.startsAt, zone)
      ? `until ${shortDay(event.endsAt, zone, fmt)}`
      : null;

  return (
    <EventPreviewRow id={event.id} url={event.url} title={event.title}>
      <Link
        href={`/events/${event.id}`}
        data-tip="Open this event's page in the app"
        className="flex min-w-0 flex-1 items-start gap-3 px-4 py-2.5"
      >
        <span className="readout mt-0.5 w-14 shrink-0 text-[12.5px] text-ink">{time}</span>
        <span
          className={cn(
            "readout mt-0.5 grid w-8 shrink-0 place-items-center rounded-sm border py-0.5 text-[11px]",
            event.score >= 70
              ? "border-ink bg-pink text-ink"
              : event.score >= 50
                ? "border-ink bg-pink-soft text-ink"
                : "border-line bg-surface-muted text-ink-soft",
          )}
          data-tip={event.scoreReasons.join(" · ") || "no signals"}
        >
          {event.score}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-serif text-sm font-semibold text-ink">{event.title}</span>
            <ChevronRight className="size-3 shrink-0 text-ink-faint" />
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
            {[event.venue, runsUntil, event.sourceName].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="hidden shrink-0 items-center gap-1.5 sm:flex">
          {showCity ? (
            <span className="rounded-sm border border-ink px-1 font-mono text-[10px] font-bold text-ink">
              {CITY_SHORT[event.city]}
            </span>
          ) : null}
          {event.free ? (
            <span className="rounded-sm border border-ink bg-mint-soft px-1.5 font-mono text-[10px] font-bold uppercase text-ink">
              free
            </span>
          ) : event.priceMin !== null ? (
            <span className="rounded-sm border border-ink px-1.5 font-mono text-[10px] font-bold text-ink">
              {fmt.symbol}{event.priceMin}
            </span>
          ) : null}
          {event.kind !== "other" ? (
            <span
              className={cn(
                "rounded-sm border border-ink px-1.5 font-mono text-[10px] font-bold uppercase",
                KIND_TONES[event.kind],
              )}
            >
              {KIND_LABELS[event.kind]}
            </span>
          ) : null}
        </span>
      </Link>

      <form action={setEventDismissedAction}>
        <input type="hidden" name="id" value={event.id} />
        <input type="hidden" name="dismissed" value={dismissedView ? "0" : "1"} />
        <button
          data-tip={
            dismissedView
              ? "Restore: bring this event back into the list"
              : "Dismiss: hide this event on this computer. You can restore it from Filters → Dismissed."
          }
          type="submit"
          aria-label={dismissedView ? `Restore ${event.title}` : `Dismiss ${event.title}`}
          className="grid size-7 place-items-center rounded-md text-ink-faint transition-colors hover:bg-surface-muted hover:text-ink"
        >
          {dismissedView ? <Undo2 className="size-3.5" /> : <X className="size-3.5" />}
        </button>
      </form>

      <form action={toggleEventStarAction}>
        <input type="hidden" name="id" value={event.id} />
        <button
          data-tip={event.starred ? "Unstar" : "Star: keep this on your short list"}
          type="submit"
          aria-label={event.starred ? `Unstar ${event.title}` : `Star ${event.title}`}
          aria-pressed={event.starred}
          className={cn(
            "grid size-7 place-items-center rounded-md transition-colors",
            event.starred ? "text-amber hover:bg-amber-soft" : "text-ink-faint hover:bg-surface-muted hover:text-ink",
          )}
        >
          <Star className={cn("size-3.5", event.starred && "fill-current")} />
        </button>
      </form>
    </EventPreviewRow>
  );
}

function Chip({
  href,
  active,
  subtle,
  children,
  "data-tip": tip,
}: {
  href: string;
  active: boolean;
  subtle?: boolean;
  children: React.ReactNode;
  "data-tip"?: string;
}) {
  return (
    <Link
      href={href}
      data-tip={tip}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex items-center gap-1.5 rounded-full border font-mono text-[12px] lowercase transition-colors",
        subtle ? "px-2.5 py-0.5" : "px-3 py-1",
        active
          ? "border-ink bg-ink text-paper"
          : "border-line-strong bg-surface text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      <span
        aria-hidden
        className={cn("led size-1.5", active ? "bg-pink shadow-[0_0_5px_var(--color-pink)]" : "bg-line")}
      />
      {children}
    </Link>
  );
}
