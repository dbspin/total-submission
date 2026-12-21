import Link from "next/link";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { AlertTriangle, ArrowUpRight } from "lucide-react";

import { CalendarButton, RefreshButton } from "@/components/research-actions";
import { addOpportunityByHandAction, binOpportunityAction, captureUrlAction, unbinOpportunityAction } from "@/server/actions";
import { cn, relativeDays } from "@/lib/utils";
import { formatDate, getFormatPrefs } from "@/server/format";
import {
  countBinnedOpportunities,
  listOpportunities,
  listPlaceOpportunities,
  listSources,
  recentNotes,
  searchOpportunities,
  sourceCounts,
  upcomingDeadlines,
  type OpportunityWithSource,
} from "@/server/queries";
import { SOURCE_KINDS, type Source, type SourceKind } from "@/server/db/schema";
import { countryLabel } from "@/lib/places";
import { AddPlaceShortcut } from "@/components/add-place-shortcut";
import { loadPlaces } from "@/server/places/store";
import { EVERYTHING, describeScope, loadProfile, profileScope, scopeIsNarrowed } from "@/server/profile";
import { aiReady } from "@/server/llm/client";

export const dynamic = "force-dynamic";

const KIND_LABELS: Record<SourceKind, string> = {
  funder: "Funders",
  publisher: "Publishers",
  residency: "Residencies",
  festival: "Festivals",
  market: "Markets",
  training: "Training & mentoring",
  job_board: "Job boards",
  event_listing: "Event listings",
  other: "Other",
};

const KIND_ORDER: SourceKind[] = [
  "funder",
  "publisher",
  "residency",
  "festival",
  "market",
  "training",
  "other",
];

function isSourceKind(value: string | undefined): value is SourceKind {
  return !!value && (SOURCE_KINDS as readonly string[]).includes(value);
}

export default async function ResearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    kind?: string;
    view?: string;
    binned?: string;
    past?: string;
    submitted?: string;
    capture_error?: string;
    add_error?: string;
    all?: string;
    place?: string;
    places?: string;
  }>;
}) {
  const fmt = getFormatPrefs();
  const ai = aiReady();
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const kind = isSourceKind(params.kind) ? params.kind : "all";
  const view =
    params.view === "sources" ? "sources" : params.view === "training" ? "training" : "deadlines";
  const binnedView = params.binned === "1";
  const submittedView = !binnedView && params.submitted === "1";
  const pastView = !binnedView && !submittedView && params.past === "1";
  const captureError = params.capture_error ?? null;
  const addError = params.add_error ?? null;

  // The profile (Settings → Your profile) narrows what shows; ?all=1 lifts it.
  const profile = loadProfile();
  const narrowed = scopeIsNarrowed(profileScope(profile));
  const showAll = params.all === "1";
  // Places the person added that carry funding or training links.
  const myPlaces = loadPlaces().filter((place) =>
    place.links.some((link) => link.kind === "funding" || link.kind === "training"),
  );
  const placeId = myPlaces.find((place) => place.id === params.place)?.id ?? null;
  const baseScope = showAll ? EVERYTHING : profileScope(profile);
  const scope = placeId ? { ...baseScope, place: placeId } : baseScope;
  const placeItems = myPlaces.length > 0 ? listPlaceOpportunities(placeId) : [];

  const radar = upcomingDeadlines(6, new Date(), scope);
  const counts = sourceCounts(scope);
  const totalSources = counts.reduce((sum, row) => sum + row.total, 0);
  const datedCount = listOpportunities({ withDeadlinesOnly: true, past: "hide", submitted: "hide", limit: 500, scope }).length;
  const pastCount = listOpportunities({ withDeadlinesOnly: true, past: "only", submitted: "hide", limit: 500, scope }).length;
  const submittedCount = listOpportunities({ submitted: "only", limit: 500, scope: EVERYTHING }).length;
  const allDatedCount = narrowed
    ? listOpportunities({ withDeadlinesOnly: true, past: "hide", submitted: "hide", limit: 500, scope: EVERYTHING }).length
    : datedCount;

  const trainingCount = listOpportunities({ kind: "training", hideClosed: true, limit: 500, scope }).length;

  // Search always looks everywhere: a name typed on purpose should be found.
  const opportunities = q
    ? searchOpportunities(q)
    : view === "deadlines"
      ? submittedView
        ? listOpportunities({ submitted: "only", limit: 200, scope: EVERYTHING })
        : listOpportunities({
            withDeadlinesOnly: true,
            limit: 200,
            binnedOnly: binnedView,
            past: binnedView ? undefined : pastView ? "only" : "hide",
            submitted: binnedView ? undefined : "hide",
            scope,
          })
      : view === "training"
        ? listOpportunities({ kind: "training", hideClosed: true, limit: 200, scope })
        : [];

  const binnedCount = countBinnedOpportunities();

  const sourceRows = view === "sources" || q ? listSources({ q, kind }, scope) : [];
  const notes = recentNotes(4);

  const href = (next: {
    view?: string;
    kind?: string;
    binned?: string | null;
    past?: string | null;
    submitted?: string | null;
    all?: boolean;
    place?: string | null;
  }) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);
    const nextPlace = next.place === undefined ? placeId : next.place;
    if (nextPlace) search.set("place", nextPlace);
    if (next.all ?? showAll) search.set("all", "1");
    if ((next.view ?? view) === "sources") search.set("view", "sources");
    if ((next.view ?? view) === "training") search.set("view", "training");
    const nextKind = next.kind ?? kind;
    if (nextKind !== "all") search.set("kind", nextKind);
    const nextBinned = next.binned === undefined ? (binnedView ? "1" : null) : next.binned;
    if ((next.view ?? view) === "deadlines" && nextBinned === "1") search.set("binned", "1");
    const nextPast = next.past === undefined ? (pastView ? "1" : null) : next.past;
    if ((next.view ?? view) === "deadlines" && nextPast === "1" && nextBinned !== "1") search.set("past", "1");
    const nextSubmitted = next.submitted === undefined ? (submittedView ? "1" : null) : next.submitted;
    if ((next.view ?? view) === "deadlines" && nextSubmitted === "1" && nextBinned !== "1") search.set("submitted", "1");
    const suffix = search.toString();
    return suffix ? `/research?${suffix}` : "/research";
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="research" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Research</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">Where the money and the outlets are</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {datedCount} dated deadlines and {totalSources} sources tracked. Connected sources are
            checked automatically, so closings and new rounds land here without you looking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RefreshButton />
          <CalendarButton />
        </div>
      </header>

      {narrowed && !q ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          <span aria-hidden className={cn("led", showAll ? "bg-line" : "bg-accent")} />
          {showAll ? (
            <span>
              Showing everything: all art forms and countries.
            </span>
          ) : (
            <span>
              Showing <span className="text-ink">{describeScope(profile)}</span>
              {allDatedCount > datedCount ? (
                <span className="text-ink-faint"> · {allDatedCount - datedCount} other deadlines hidden</span>
              ) : null}
            </span>
          )}
          <Link
            href={href({ all: !showAll })}
            className="text-accent-ink underline underline-offset-2"
            data-tip={showAll ? "Back to your art forms and countries" : "Show calls from every art form and country"}
          >
            {showAll ? "Only mine" : "Show everything"}
          </Link>
          <Link
            href="/settings#profile"
            className="ml-auto text-ink-faint hover:text-ink"
            data-tip="Change what you make, whether you want jobs and where you apply"
          >
            Change
          </Link>
        </div>
      ) : null}

      {captureError ? (
        <div className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger">
          <span className="font-medium">Capture failed.</span> {captureError}
        </div>
      ) : null}

      {addError ? (
        <div className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-[12.5px] leading-relaxed text-danger">
          <span className="font-medium">Not added.</span> {addError}
        </div>
      ) : null}

      {q ? (
        <section aria-labelledby="search-heading" className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-line-strong bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
            <span aria-hidden className="led bg-accent" />
            <h2 id="search-heading" className="font-normal">
              Results for <span className="text-ink">“{q}”</span>
              <span className="text-ink-faint">
                {" "}· {opportunities.length} {opportunities.length === 1 ? "call" : "calls"}, {sourceRows.length}{" "}
                {sourceRows.length === 1 ? "source" : "sources"} · searching everything
              </span>
            </h2>
            <Link
              href="/research"
              className="ml-auto text-accent-ink underline underline-offset-2"
              data-tip="Clear the search and go back to Research"
            >
              Clear search
            </Link>
          </div>
          {opportunities.length === 0 && sourceRows.length === 0 ? (
            <div className="card px-6 py-14 text-center">
              <p className="font-serif text-lg text-ink">Nothing matches “{q}”.</p>
              <p className="mt-2 text-sm text-ink-soft">Try a scheme name, a funder or a discipline.</p>
            </div>
          ) : null}
          {opportunities.length > 0 ? (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {opportunities.map((opportunity) => (
                <li key={opportunity.id} className="transition-colors hover:bg-surface-muted">
                  <OpportunityRow opportunity={opportunity} fmt={fmt} />
                </li>
              ))}
            </ul>
          ) : null}
          {sourceRows.length > 0 ? (
            <div className="space-y-2.5">
              <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">Sources</h3>
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {sourceRows.map((source) => (
                  <li key={source.id}>
                    <SourceCard source={source} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : (
        <>
      {radar.length > 0 ? (
        <section aria-labelledby="radar-heading" className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2
              id="radar-heading"
              className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint"
            >
              Deadline radar
            </h2>
            <Link
              href={href({ view: "deadlines" })}
              className="text-[12px] text-ink-faint hover:text-ink"
            >
              See all →
            </Link>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {radar.map((item) => (
              <li key={item.id}>
                <DeadlineCard opportunity={item} fmt={fmt} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {myPlaces.length > 0 ? (
        <section aria-labelledby="places-heading" className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2
              id="places-heading"
              className="mr-1 text-xs font-medium uppercase tracking-[0.14em] text-ink-faint"
            >
              My places
            </h2>
            <PlaceChip href={href({ place: null })} active={!placeId}>
              All
            </PlaceChip>
            {myPlaces.map((place) => (
              <PlaceChip key={place.id} href={href({ place: place.id })} active={placeId === place.id}>
                {place.name} <span className="text-ink-faint">{countryLabel(place.country)}</span>
              </PlaceChip>
            ))}
            <Link href="/settings#places" className="ml-auto text-[12px] text-ink-faint hover:text-ink">
              Edit places
            </Link>
          </div>
          {placeItems.length > 0 ? (
            <ul className="divide-y divide-line rounded-md border border-line bg-surface">
              {placeItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/research/opportunities/${item.id}`}
                    className="flex items-baseline justify-between gap-3 px-3 py-2 text-[13px] hover:bg-surface-muted"
                  >
                    <span className="min-w-0 truncate text-ink">{item.title}</span>
                    <span className="shrink-0 text-[11.5px] text-ink-faint">{item.sourceName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-ink-faint">
              Nothing from your places yet. Links without a feed appear under Sources; a feed’s items
              show here after its first check (Settings → My places → Check).
            </p>
          )}
        </section>
      ) : null}

      <div className="flex items-center gap-1 border-b border-line pb-2">
        <ViewTab data-tip="Calls with a closing date, soonest first" href={href({ view: "deadlines", past: null, binned: null, submitted: null })} active={view === "deadlines" && !pastView && !submittedView && !binnedView}>
          Deadlines <span className="text-ink-faint">{datedCount}</span>
        </ViewTab>
        <ViewTab data-tip="Courses, mentoring and skills schemes" href={href({ view: "training" })} active={view === "training"}>
          Training &amp; mentoring <span className="text-ink-faint">{trainingCount}</span>
        </ViewTab>
        <ViewTab data-tip="Every organisation the app follows, connected or manual" href={href({ view: "sources" })} active={view === "sources"}>
          Sources <span className="text-ink-faint">{totalSources}</span>
        </ViewTab>
        {pastCount > 0 || pastView ? (
          <ViewTab
            data-tip={pastView ? "Back to open calls" : "Calls that have closed or whose deadline has passed"}
            href={href({ view: "deadlines", past: pastView ? null : "1", binned: null, submitted: null })}
            active={pastView}
          >
            Past <span className="text-ink-faint">{pastCount}</span>
          </ViewTab>
        ) : null}
        {submittedCount > 0 || submittedView ? (
          <ViewTab
            data-tip={submittedView ? "Back to open calls" : "Schemes you have already applied to. They leave Deadlines once sent"}
            href={href({ view: "deadlines", submitted: submittedView ? null : "1", past: null, binned: null })}
            active={submittedView}
          >
            Submitted <span className="text-ink-faint">{submittedCount}</span>
          </ViewTab>
        ) : null}
        {binnedCount > 0 || binnedView ? (
          <ViewTab
            data-tip={binnedView ? "Back to the full list" : "Calls you binned. Restore any of them from here"}
            href={href({ view: "deadlines", binned: binnedView ? null : "1", past: null, submitted: null })}
            active={binnedView}
          >
            Binned <span className="text-ink-faint">{binnedCount}</span>
          </ViewTab>
        ) : null}
        <span className="ml-auto flex items-center gap-2 pl-3">
          <AddPlaceShortcut tab="/research" kind="funding" notice={params.places} />
        </span>
        <span className="hidden text-[12px] text-ink-faint sm:block">
          {q ? `Matching “${q}”` : ""}
        </span>
      </div>

      {view === "deadlines" || view === "training" ? (
        opportunities.length === 0 ? (
          <div className="card px-6 py-14 text-center">
            <p className="font-serif text-lg text-ink">
              {q
                ? `Nothing matches “${q}”.`
                : view === "training"
                  ? "No courses or mentorships yet."
                  : "No deadlines harvested yet."}
            </p>
            <p className="mt-2 text-sm text-ink-soft">
              {q
                ? "Try a scheme name or a discipline."
                : view === "training"
                  ? "Hit “Check now” to read the Screen Skills Ireland course list."
                  : "Hit “Check now” to harvest the Arts Council and Screen Ireland pages."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {opportunities.map((opportunity) => (
              <li
                key={opportunity.id}
                className="flex items-center gap-2 pr-3 transition-colors hover:bg-surface-muted"
              >
                <div className="min-w-0 flex-1">
                  <OpportunityRow opportunity={opportunity} fmt={fmt} />
                </div>
                <form action={binnedView ? unbinOpportunityAction : binOpportunityAction}>
                  <input type="hidden" name="id" value={opportunity.id} />
                  <button
                    type="submit"
                    className="rounded border border-line px-1.5 py-0.5 text-[10.5px] text-ink-faint transition-colors hover:border-line-strong hover:text-ink"
                    data-tip={binnedView ? "Put this call back in the list" : "Not for me: hide it (you can restore it from Binned)"}
                  >
                    {binnedView ? "Restore" : "Bin"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <FilterChip href={href({ kind: "all" })} active={kind === "all"} label="All" count={totalSources} />
            {KIND_ORDER.filter((value) => counts.some((row) => row.kind === value)).map((value) => {
              const row = counts.find((entry) => entry.kind === value);
              return (
                <FilterChip
                  key={value}
                  href={href({ kind: value })}
                  active={kind === value}
                  label={KIND_LABELS[value]}
                  count={row?.total ?? 0}
                />
              );
            })}
          </div>

          {sourceRows.length === 0 ? (
            <div className="card px-6 py-14 text-center">
              <p className="font-serif text-lg text-ink">Nothing matches “{q}”.</p>
              <p className="mt-2 text-sm text-ink-soft">
                <Link href={href({ kind: "all" })} className="text-accent-ink underline underline-offset-2">
                  Clear the filters
                </Link>{" "}
                and try a funder name or a discipline such as <em>documentary</em>.
              </p>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {sourceRows.map((source) => (
                <li key={source.id}>
                  <SourceCard source={source} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {notes.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-faint">
            Recent notes
          </h2>
          <ul className="grid gap-2.5 md:grid-cols-2">
            {notes.map((note) => (
              <li key={note.id}>
                {note.href ? (
                  <Link
                    href={note.href}
                    data-tip={`Open this note on ${note.belongsTo}`}
                    className="card group block h-full p-4 transition-colors hover:border-line-strong"
                  >
                    <p className="flex items-start justify-between gap-2 font-serif text-sm font-semibold text-ink">
                      <span>{note.title}</span>
                      <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-ink-faint transition-colors group-hover:text-ink" />
                    </p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-wide text-ink-faint">
                      {note.belongsTo}
                    </p>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line text-[13px] leading-relaxed text-ink-soft">
                      {note.bodyMd}
                    </p>
                  </Link>
                ) : (
                  <details className="card group h-full p-4">
                    <summary
                      data-tip="Show the whole note"
                      className="cursor-pointer list-none [&::-webkit-details-marker]:hidden"
                    >
                      <p className="font-serif text-sm font-semibold text-ink">{note.title}</p>
                      <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-ink-soft group-open:hidden">
                        {note.bodyMd}
                      </p>
                    </summary>
                    <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-ink-soft">
                      {note.bodyMd}
                    </p>
                    <p className="mt-2 text-[10px] uppercase tracking-wide text-ink-faint">
                      {formatDate(note.createdAt)}
                    </p>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className="card p-4" open={addError ? true : undefined}>
        <summary
          data-tip="Type in a funding call you found yourself. Nothing is sent anywhere"
          className="cursor-pointer font-serif text-sm font-semibold text-ink"
        >
          Add a funding opportunity by typing
        </summary>
        <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
          For a call you read about somewhere. Only a title is needed; leave out anything you don't
          know. Nothing is looked up or sent.
        </p>
        <form action={addOpportunityByHandAction} className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-[12px] text-ink-soft sm:col-span-2">
            Title
            <input name="title" required maxLength={200} placeholder="Short Film Award 2027" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft">
            Funder
            <input name="funder" placeholder="County council, festival, trust…" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft">
            Link
            <input name="url" type="text" inputMode="url" placeholder="https://" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft">
            Deadline
            <input name="deadline" type="date" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft">
            Amount
            <input name="amount" placeholder="Up to €10,000" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft">
            Kind
            <select name="kind" defaultValue="scheme" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none">
              <option value="scheme">Scheme or grant</option>
              <option value="open_call">Open call</option>
              <option value="commission">Commission</option>
              <option value="residency">Residency</option>
              <option value="festival">Festival</option>
              <option value="training">Training</option>
              <option value="publication">Publication</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="block text-[12px] text-ink-soft">
            Art form
            <select name="disciplines" defaultValue="" className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none">
              <option value="">Not stated</option>
              <option value="film">Film</option>
              <option value="documentary">Documentary</option>
              <option value="animation">Animation</option>
              <option value="tv">TV</option>
              <option value="literature">Writing</option>
              <option value="theatre">Theatre</option>
              <option value="visual">Visual art</option>
              <option value="music">Music</option>
              <option value="radio">Radio and audio</option>
              <option value="multidisciplinary">Several</option>
            </select>
          </label>
          <label className="block text-[12px] text-ink-soft sm:col-span-2">
            Who can apply
            <textarea name="eligibility" rows={2} className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <label className="block text-[12px] text-ink-soft sm:col-span-2">
            Notes
            <textarea name="notes" rows={2} className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none" />
          </label>
          <div className="sm:col-span-2">
            <button
              data-tip="Adds this call to Research and opens it"
              type="submit"
              className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
            >
              Add
            </button>
          </div>
        </form>
      </details>

      {ai ? (
        <section className="card border-dashed p-4">
          <h2 className="font-serif text-sm font-semibold text-ink">Manually Add funding source</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-ink-faint">
            For a page with no adapter — a county council scheme, a new prize, a one-off call. The page
            is fetched, read once and cached; the same URL is never parsed twice.
          </p>
          <form action={captureUrlAction} className="mt-3 flex flex-wrap items-center gap-2">
            <input
              name="url"
              type="url"
              required
              placeholder="https://www.example.ie/funding"
              className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
            />
            <button
              data-tip="Reads this page once and adds its call to Research (one small AI call)"
              type="submit"
              className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
            >
              Add
            </button>
          </form>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            This page's text will be sent to {ai.label} ({ai.host}) to be read. One small model call,
            capped monthly in Settings.
          </p>
        </section>
      ) : null}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

function formatDeadlineTime(value: Date | null, fmt: FormatPrefs): string {
  if (!value) return "No date published";
  return fmtDate(value, fmt, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Dublin",
  });
}

function daysUntil(value: Date | null): number | null {
  if (!value) return null;
  const today = new Date();
  const startOfDay = (date: Date) =>
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((startOfDay(value) - startOfDay(today)) / 86_400_000);
}

function DaysPill({ closesAt, status }: { closesAt: Date | null; status: string }) {
  if (status === "closed") {
    return (
      <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[11px] text-ink-faint">
        closed
      </span>
    );
  }
  const days = daysUntil(closesAt);
  if (days === null) {
    return (
      <span className="rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[11px] text-ink-faint">
        no date
      </span>
    );
  }
  const tone =
    days < 0
      ? "border-line bg-surface-muted text-ink-faint"
      : days <= 3
        ? "border-danger/25 bg-danger-soft text-danger"
        : days <= 10
          ? "border-amber/25 bg-amber-soft text-amber"
          : "border-mint/30 bg-mint-soft text-mint-ink";

  return (
    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium", tone)}>
      {days < 0 ? `${Math.abs(days)}d ago` : days === 0 ? "today" : `${days}d`}
    </span>
  );
}

function DeadlineCard({ opportunity, fmt }: { opportunity: OpportunityWithSource; fmt: FormatPrefs }) {
  return (
    <Link
      href={`/research/opportunities/${opportunity.id}`}
      className="card flex h-full flex-col gap-2 p-3.5 transition-colors hover:border-line-strong"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="truncate text-[11px] uppercase tracking-wide text-ink-faint">
          {opportunity.sourceName ?? "Manual"}
        </p>
        <DaysPill closesAt={opportunity.closesAt} status={opportunity.status} />
      </div>
      <p className="line-clamp-2 font-serif text-[13.5px] font-semibold leading-snug text-ink">
        {opportunity.title}
      </p>
      <p className="mt-auto text-[11.5px] text-ink-soft">
        {formatDeadlineTime(opportunity.closesAt, fmt)}
      </p>
    </Link>
  );
}

function OpportunityRow({ opportunity, fmt }: { opportunity: OpportunityWithSource; fmt: FormatPrefs }) {
  const closes = opportunity.closesAt;
  const day = closes ? closes.getDate() : null;
  const month = closes
    ? fmtDate(closes, fmt, { month: "short", timeZone: "Europe/Dublin" })
    : null;

  return (
    <Link
      href={`/research/opportunities/${opportunity.id}`}
      className="flex items-start gap-4 px-4 py-3 transition-colors hover:bg-surface-muted"
    >
      <div className="w-11 shrink-0 text-center">
        <p className="readout text-lg leading-none text-ink">{day ?? "—"}</p>
        <p className="mt-0.5 text-[10px] uppercase tracking-wide text-ink-faint">{month ?? "none"}</p>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate font-serif text-sm font-semibold text-ink">{opportunity.title}</p>
        <p className="mt-0.5 truncate text-[12px] text-ink-soft">
          {opportunity.sourceName ?? "Added manually"}
          {opportunity.kind === "training" && opportunity.summary
            ? ` · ${opportunity.summary.replace(/^Screen Skills Ireland( course)? · /, "")}`
            : opportunity.disciplines.length > 0
              ? ` · ${opportunity.disciplines.join(", ")}`
              : ""}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 pt-0.5">
        {opportunity.confidence < 0.9 ? (
          <span data-tip="Deadline parsed with assumptions — confirm with the funder">
            <AlertTriangle className="size-3.5 text-amber" />
          </span>
        ) : null}
        <DaysPill closesAt={closes} status={opportunity.status} />
      </div>
    </Link>
  );
}

function SourceCard({ source }: { source: Source }) {
  return (
    <div className="card flex h-full flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-serif text-[15px] font-semibold leading-snug text-ink">{source.name}</h2>
        <span className="mt-0.5 shrink-0 rounded-full border border-line bg-surface-muted px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-soft">
          {KIND_LABELS[source.kind].replace(/s$/, "")}
        </span>
      </div>

      <p className="line-clamp-3 text-[13px] leading-relaxed text-ink-soft">{source.description}</p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap gap-1">
          {source.disciplines.slice(0, 3).map((discipline) => (
            <span
              key={discipline}
              className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent-strong"
            >
              {discipline}
            </span>
          ))}
          {source.disciplines.length > 3 ? (
            <span className="text-[10px] text-ink-faint">+{source.disciplines.length - 3}</span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span
            className={cn(
              "flex items-center gap-1 text-[10px] font-medium",
              source.lastStatus === "error"
                ? "text-danger"
                : source.adapterKey
                  ? "text-accent-ink"
                  : "text-ink-faint",
            )}
            data-tip={
              source.lastStatus === "error"
                ? (source.lastError ?? "Last check failed")
                : source.lastCheckedAt
                  ? `Last checked ${formatDate(source.lastCheckedAt)}`
                  : source.adapterKey
                    ? "Connected — checked automatically"
                    : "Manual — add opportunities yourself"
            }
          >
            <span
              aria-hidden
              className={cn(
                "size-1.5 rounded-full",
                source.lastStatus === "error"
                  ? "bg-danger"
                  : source.adapterKey
                    ? "bg-accent"
                    : "bg-line-strong",
              )}
            />
            {source.lastStatus === "error" ? "Error" : source.adapterKey ? "Auto" : "Manual"}
          </span>
          <a
            href={source.url}
            target="_blank"
            rel="noreferrer noopener"
            aria-label={`Open ${source.name} in a new tab`}
            className="grid size-7 place-items-center rounded-md border border-transparent text-ink-faint transition-colors hover:border-line hover:bg-surface-muted hover:text-ink"
          >
            <ArrowUpRight className="size-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}

function FilterChip({
  href,
  label,
  count,
  active,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[12px] lowercase transition-colors",
        active
          ? "border-ink bg-ink text-paper"
          : "border-line-strong bg-surface text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      <span
        aria-hidden
        className={cn("led size-1.5", active ? "bg-accent shadow-[0_0_5px_var(--color-accent)]" : "bg-line")}
      />
      {label}
      <span className={cn("text-[11px]", active ? "text-accent" : "text-ink-faint")}>{count}</span>
    </Link>
  );
}

function PlaceChip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "rounded-md border px-2.5 py-1 text-[12.5px] transition-colors",
        active
          ? "border-ink bg-accent text-ink"
          : "border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

function ViewTab({
  href,
  active,
  children,
  "data-tip": tip,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
  "data-tip"?: string;
}) {
  return (
    <Link
      href={href}
      data-tip={tip}
      aria-current={active ? "page" : undefined}
      className={cn(
        "-mb-2 rounded-t-md border-b-[3px] px-3 py-2 font-mono text-[12.5px] lowercase tracking-wide transition-colors",
        active
          ? "border-accent text-ink"
          : "border-transparent text-ink-soft hover:border-line-strong hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}


