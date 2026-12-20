import { Download, ExternalLink, Plus, RefreshCw, Trash2, Upload } from "lucide-react";

import {
  COUNTRY_CODES_OFFERED,
  PLACE_LINK_KINDS,
  PLACE_LINK_LABELS,
  countryLabel,
  type Place,
} from "@/lib/places";
import { AutoSaveForm } from "@/components/auto-save-form";
import { getDb } from "@/server/db";
import { sources } from "@/server/db/schema";
import {
  addPlaceAction,
  addPlaceLinkAction,
  addStarterPackAction,
  checkPlaceLinkAction,
  importPlacesPackAction,
  removePlaceAction,
  removePlaceLinkAction,
  updatePlaceAction,
} from "@/server/places/actions";
import { listStarterPacks } from "@/server/places/starter-packs";
import { loadPlaces, placeSourceId } from "@/server/places/store";

const buttonClass =
  "flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink";
const inputClass =
  "h-8 w-full rounded-md border border-line bg-surface px-2 text-[13px] text-ink placeholder:text-ink-faint";
const labelClass = "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";

function timeZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(key: string): string[] }).supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}

type Health = { status: string | null; error: string | null; checked: Date | null };

function StatusBadge({ hasFeed, health }: { hasFeed: boolean; health?: Health }) {
  if (!hasFeed) {
    return (
      <span className="rounded border border-line px-1.5 text-[11px] text-ink-faint" data-tip="No feed: it appears as a link to open yourself">
        link only
      </span>
    );
  }
  if (health?.status === "error") {
    return (
      <span
        className="rounded border border-ink bg-pink px-1.5 text-[11px] font-medium text-ink"
        data-tip={health.error ?? "The last check failed"}
      >
        failing
      </span>
    );
  }
  if (health?.status === "ok") {
    return (
      <span className="rounded border border-line bg-mint-soft px-1.5 text-[11px] text-ink" data-tip="The last check worked">
        working
      </span>
    );
  }
  return <span className="rounded border border-line px-1.5 text-[11px] text-ink-faint">not checked yet</span>;
}

function LinkForm({ place }: { place?: Place }) {
  return (
    <>
      <select name="kind" className={inputClass} aria-label="What the link is for" defaultValue="jobs">
        {PLACE_LINK_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {PLACE_LINK_LABELS[kind]}
          </option>
        ))}
      </select>
      <input name="label" className={inputClass} placeholder="Name, e.g. Arts jobs board" aria-label="Link name" />
      <input
        name="url"
        type="url"
        className={inputClass}
        placeholder="Page address (https://…)"
        aria-label="Page address"
        required={!!place}
      />
      <input
        name="feedUrl"
        type="url"
        className={inputClass}
        placeholder="Feed address, if the site has one (optional)"
        aria-label="Feed address"
      />
    </>
  );
}

/**
 * Settings → My places: cities and regions the person adds themselves, each with
 * links to jobs, funding, training and events pages. A link with an RSS, Atom
 * or iCal feed is read by the app; the rest stay links to open.
 */
export function PlacesSection({ params }: { params: { places?: string } }) {
  const places = loadPlaces();
  const health = new Map<string, Health>(
    getDb()
      .select()
      .from(sources)
      .all()
      .filter((source) => source.id.startsWith("place:"))
      .map((source) => [
        source.id,
        { status: source.lastStatus, error: source.lastError, checked: source.lastCheckedAt },
      ]),
  );
  const zones = timeZones();
  const starterPacks = listStarterPacks();

  return (
    <section id="places" className="card scroll-mt-24 p-5 lg:col-span-2" data-section="research">
      <h2 className="font-serif text-sm font-semibold text-ink">My places</h2>
      <p className="mt-1 max-w-3xl text-[11.5px] leading-relaxed text-ink-faint">
        The app comes with sources for Ireland, the UK, Germany and Georgia; for the United States and anywhere else, add your own here. Add your own city or
        region here: give it links to job boards, funders, training and event listings. If a site
        offers a feed (RSS, Atom, or an .ics calendar for events) the app reads it for you. Anything
        without a feed stays a link in Research, Jobs or Events. Each place appears as a filter
        there. Check a site’s terms before pointing the app at it; it follows robots.txt and reads
        a feed at most once a day.
      </p>

      {params.places ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          {params.places}
        </p>
      ) : null}

      <div className="mt-4 space-y-3">
        {places.length === 0 ? (
          <p className="text-[12.5px] text-ink-soft">
            No places yet. Add one below, or import a pack someone shared.
          </p>
        ) : null}

        {places.map((place) => (
          <div key={place.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-ink">
                {place.name} <span className="font-normal text-ink-faint">· {countryLabel(place.country)}</span>
              </h3>
              <div className="flex gap-2">
                <a href={`/api/places/export?place=${encodeURIComponent(place.id)}`} className={buttonClass} data-tip="Save this place as a pack file to share">
                  <Download className="size-3.5" /> Pack
                </a>
                <form action={removePlaceAction}>
                  <input type="hidden" name="place" value={place.id} />
                  <button type="submit" className={buttonClass} data-tip="Remove this place, its links and what they found">
                    <Trash2 className="size-3.5" /> Remove
                  </button>
                </form>
              </div>
            </div>

            <ul className="mt-2 divide-y divide-line">
              {place.links.length === 0 ? (
                <li className="py-1.5 text-[12px] text-ink-faint">No links yet.</li>
              ) : null}
              {place.links.map((link) => {
                const sourceId = placeSourceId(place, link);
                return (
                  <li key={link.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-[12.5px]">
                    <span className="w-16 shrink-0 text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                      {PLACE_LINK_LABELS[link.kind]}
                    </span>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-w-0 items-center gap-1 text-ink underline-offset-2 hover:underline"
                    >
                      <span className="truncate">{link.label}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                    <StatusBadge hasFeed={!!link.feedUrl} health={health.get(sourceId)} />
                    {health.get(sourceId)?.status === "error" ? (
                      <span className="min-w-0 max-w-full truncate text-[11.5px] text-ink-soft">
                        {health.get(sourceId)?.error}
                      </span>
                    ) : null}
                    <span className="ml-auto flex gap-1.5">
                      {link.feedUrl ? (
                        <form action={checkPlaceLinkAction}>
                          <input type="hidden" name="source" value={sourceId} />
                          <button type="submit" className={buttonClass} data-tip="Read the feed now">
                            <RefreshCw className="size-3.5" /> Check
                          </button>
                        </form>
                      ) : null}
                      <form action={removePlaceLinkAction}>
                        <input type="hidden" name="place" value={place.id} />
                        <input type="hidden" name="link" value={link.id} />
                        <button type="submit" className={buttonClass} data-tip="Remove this link">
                          <Trash2 className="size-3.5" />
                        </button>
                      </form>
                    </span>
                  </li>
                );
              })}
            </ul>

            <details className="mt-2">
              <summary className="cursor-pointer text-[12.5px] text-ink-soft">Add a link or change settings</summary>
              <div className="mt-2 grid gap-3 md:grid-cols-2">
                <form action={addPlaceLinkAction} className="grid gap-1.5">
                  <input type="hidden" name="place" value={place.id} />
                  <LinkForm place={place} />
                  <button type="submit" className={buttonClass}>
                    <Plus className="size-3.5" /> Add link
                  </button>
                </form>
                <AutoSaveForm action={updatePlaceAction} className="grid content-start gap-1.5">
                  <input type="hidden" name="place" value={place.id} />
                  <label className={labelClass}>Time zone (for event times)</label>
                  <input spellCheck={false} autoCorrect="off" autoCapitalize="off" type="text" name="timeZone" list="zones" defaultValue={place.timeZone ?? ""} data-server={place.timeZone ?? ""} data-commit="blur" placeholder="e.g. Europe/Lisbon" aria-label="Time zone" className={inputClass} />
                  <label className={labelClass}>Only keep feed items mentioning</label>
                  <input
                    type="text"
                    name="searchWords"
                    defaultValue={place.searchWords ?? ""}
                    data-server={place.searchWords ?? ""}
                    placeholder="e.g. film, arts, artist (any one; blank keeps all)"
                    aria-label="Search words"
                    className={inputClass}
                  />
                  <p className="text-[11.5px] text-ink-faint">These two save by themselves.</p>
                </AutoSaveForm>
              </div>
            </details>
          </div>
        ))}
      </div>

      <datalist id="zones">
        {zones.map((zone) => (
          <option key={zone} value={zone} />
        ))}
      </datalist>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <form action={addPlaceAction} className="grid content-start gap-1.5">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Add a place</h3>
          <input name="name" className={inputClass} placeholder="City or region, e.g. Lisbon" aria-label="Place name" required />
          <select name="country" className={inputClass} aria-label="Country" defaultValue="" required>
            <option value="" disabled>
              Country…
            </option>
            {[...COUNTRY_CODES_OFFERED]
              .sort((a, b) => countryLabel(a).localeCompare(countryLabel(b)))
              .map((code) => (
                <option key={code} value={code}>
                  {countryLabel(code)}
                </option>
              ))}
          </select>
          <input spellCheck={false} autoCorrect="off" autoCapitalize="off" name="timeZone" list="zones" className={inputClass} placeholder="Time zone (optional), e.g. Europe/Lisbon" aria-label="Time zone" />
          <input name="searchWords" className={inputClass} placeholder="Only keep feed items mentioning… (optional)" aria-label="Search words" />
          <p className="pt-1 text-[11.5px] text-ink-faint">A first link, if you have one (more can be added after):</p>
          <LinkForm />
          <button type="submit" className={buttonClass}>
            <Plus className="size-3.5" /> Add place
          </button>
        </form>

        <div className="grid content-start gap-5">
          <form action={addStarterPackAction} className="grid gap-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Add a starter pack</h3>
            <p className="text-[12px] leading-relaxed text-ink-soft">
              Ready-made places and links for the US or parts of Europe. Adding one only adds what you
              don’t have; remove anything you don’t want afterwards. Links with a feed are read by the
              app, the rest are links to open.
            </p>
            <select name="pack" className={inputClass} aria-label="Starter pack" defaultValue="" required>
              <option value="" disabled>
                Choose a pack…
              </option>
              {starterPacks.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.title}: {pack.blurb}
                </option>
              ))}
            </select>
            <button type="submit" className={buttonClass}>
              <Plus className="size-3.5" /> Add starter pack
            </button>
          </form>

          <form action={importPlacesPackAction} className="grid gap-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Import a pack</h3>
            <p className="text-[12px] leading-relaxed text-ink-soft">
              A pack is a small file of places and links someone shared (the repository’s{" "}
              <span className="font-mono">packs/</span> folder has some). Importing adds what you don’t
              have and never changes what you do; it only contains web addresses, no code.
            </p>
            <input
              type="file"
              name="file"
              accept=".json,application/json"
              className="block w-full text-[12px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2.5 file:py-1 file:text-[12px] file:text-ink-soft"
            />
            <button type="submit" className={buttonClass}>
              <Upload className="size-3.5" /> Import pack
            </button>
          </form>

          <div className="grid gap-1.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-ink-faint">Share yours</h3>
            <p className="text-[12px] leading-relaxed text-ink-soft">
              Save all your places as one pack to send to a friend, or to add to the shared{" "}
              <span className="font-mono">packs/</span> folder (see its README).
            </p>
            <a
              href="/api/places/export"
              className={`${buttonClass} w-fit ${places.length === 0 ? "pointer-events-none opacity-50" : ""}`}
              aria-disabled={places.length === 0}
            >
              <Download className="size-3.5" /> Export all places
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
