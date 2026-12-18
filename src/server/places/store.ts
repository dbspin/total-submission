import { eq, like } from "drizzle-orm";

import { getDb, type DB } from "../db";
import { settings, sources, type SourceKind } from "../db/schema";
import {
  cleanPlace,
  MAX_PLACES,
  placeId,
  type Place,
  type PlaceLink,
  type PlaceLinkKind,
} from "@/lib/places";

/**
 * "My places", kept as one setting (`places.list`, JSON). Settings that start
 * with `places.` travel through the sync folder like the other preferences, so
 * a second Mac sees the same places; they are never part of the repository.
 *
 * Each link also becomes a row in `sources` (id `place:<place>:<link>`), which
 * is how it reaches Research, Jobs and Events. A link with a feed is read by
 * the generic feed reader; a link without one stays a plain link.
 */

export const PLACES_KEY = "places.list";
export const PLACE_SOURCE_PREFIX = "place:";

const KIND_FOR_LINK: Record<PlaceLinkKind, SourceKind> = {
  jobs: "job_board",
  funding: "funder",
  training: "training",
  events: "event_listing",
};

/** Adapter keys for feed-reading place links (see feeds/adapters.ts). */
export const PLACE_ADAPTER_KEYS = {
  funding: "place_feed",
  training: "place_feed",
  jobs: "place_feed_jobs",
  events: "place_feed_events",
} as const;

export function loadPlaces(db: DB = getDb()): Place[] {
  const row = db.select().from(settings).where(eq(settings.key, PLACES_KEY)).get();
  if (!row?.value) return [];
  try {
    const parsed: unknown = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    const places: Place[] = [];
    for (const entry of parsed.slice(0, MAX_PLACES)) {
      const cleaned = cleanPlace(entry);
      if (cleaned) places.push({ ...cleaned.place, id: String((entry as { id?: unknown }).id ?? cleaned.place.id) });
    }
    return places;
  } catch {
    return [];
  }
}

export function savePlaces(places: Place[], db: DB = getDb()): void {
  const value = JSON.stringify(places.slice(0, MAX_PLACES));
  db.insert(settings)
    .values({ key: PLACES_KEY, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
  syncPlaceSources(db);
}

/** Adds a place, or replaces the one with the same id. */
export function upsertPlace(place: Place, db: DB = getDb()): void {
  const places = loadPlaces(db);
  const index = places.findIndex((existing) => existing.id === place.id);
  if (index >= 0) places[index] = place;
  else places.push(place);
  savePlaces(places, db);
}

export function removePlace(id: string, db: DB = getDb()): void {
  savePlaces(
    loadPlaces(db).filter((place) => place.id !== id),
    db,
  );
}

export type MergeResult = { addedPlaces: number; addedLinks: number; skipped: number };

/**
 * Adds a pack's places. A place you already have (same id) keeps everything it
 * has and only gains links it lacks, so importing a pack twice changes nothing.
 */
export function mergePlaces(incoming: Place[], db: DB = getDb()): MergeResult {
  const places = loadPlaces(db);
  const result: MergeResult = { addedPlaces: 0, addedLinks: 0, skipped: 0 };

  for (const place of incoming) {
    const existing = places.find((candidate) => candidate.id === place.id);
    if (!existing) {
      if (places.length >= MAX_PLACES) {
        result.skipped += 1;
        continue;
      }
      places.push(place);
      result.addedPlaces += 1;
      result.addedLinks += place.links.length;
      continue;
    }
    const have = new Set(existing.links.map((link) => `${link.kind}|${link.url}`));
    for (const link of place.links) {
      if (have.has(`${link.kind}|${link.url}`)) continue;
      const id = existing.links.some((other) => other.id === link.id)
        ? `${link.id}-${existing.links.length + 1}`
        : link.id;
      existing.links.push({ ...link, id });
      result.addedLinks += 1;
    }
  }
  savePlaces(places, db);
  return result;
}

/* ------------------------------------------------------------------ */
/* Places as sources                                                   */
/* ------------------------------------------------------------------ */

export function placeSourceId(place: Pick<Place, "id">, link: Pick<PlaceLink, "id">): string {
  return `${PLACE_SOURCE_PREFIX}${place.id}:${link.id}`;
}

function sourceRow(place: Place, link: PlaceLink) {
  const hasFeed = !!link.feedUrl;
  const config: Record<string, string> = {
    place: place.id,
    city: place.id,
    country: place.country,
    linkKind: link.kind,
  };
  if (link.feedUrl) config.feedUrl = link.feedUrl;
  if (place.searchWords) config.words = place.searchWords;
  if (place.timeZone) config.timeZone = place.timeZone;
  if (link.kind === "jobs") {
    config.placeName = place.name;
  }
  return {
    id: placeSourceId(place, link),
    name: link.label,
    kind: KIND_FOR_LINK[link.kind],
    disciplines: [],
    country: place.country,
    url: link.url,
    description: `${place.name}: added by you in My places`,
    adapterKey: hasFeed ? PLACE_ADAPTER_KEYS[link.kind] : null,
    listUrl: link.feedUrl ?? null,
    configJson: config,
  };
}

/**
 * Makes the `sources` table match the places list: new links appear, edited
 * links update (keeping their check history), removed links disappear.
 */
export function syncPlaceSources(db: DB = getDb()): void {
  const places = loadPlaces(db);
  const wanted = new Map<string, ReturnType<typeof sourceRow>>();
  for (const place of places) {
    for (const link of place.links) wanted.set(placeSourceId(place, link), sourceRow(place, link));
  }

  const existing = db
    .select({ id: sources.id })
    .from(sources)
    .where(like(sources.id, `${PLACE_SOURCE_PREFIX}%`))
    .all();

  for (const row of existing) {
    if (!wanted.has(row.id)) db.delete(sources).where(eq(sources.id, row.id)).run();
  }

  for (const [id, row] of wanted) {
    const stored = db.select().from(sources).where(eq(sources.id, id)).get();
    if (!stored) {
      db.insert(sources).values(row).run();
      continue;
    }
    const feedChanged = (stored.listUrl ?? null) !== row.listUrl || stored.url !== row.url;
    db.update(sources)
      .set({
        name: row.name,
        kind: row.kind,
        country: row.country,
        url: row.url,
        description: row.description,
        adapterKey: row.adapterKey,
        listUrl: row.listUrl,
        configJson: row.configJson,
        // A new address starts a fresh check; the old validators don't apply.
        ...(feedChanged ? { etag: null, lastModified: null, lastStatus: "never" as const, lastError: null } : {}),
      })
      .where(eq(sources.id, id))
      .run();
  }
}

/* ------------------------------------------------------------------ */
/* What the rest of the app asks                                       */
/* ------------------------------------------------------------------ */

export function placeCountries(places: Place[] = loadPlaces()): string[] {
  return [...new Set(places.map((place) => place.country))];
}

/** Countries where the person added a jobs link: the job pipeline keeps their adverts. */
export function placeJobCountries(places: Place[] = loadPlaces()): string[] {
  return [
    ...new Set(
      places.filter((place) => place.links.some((link) => link.kind === "jobs")).map((place) => place.country),
    ),
  ];
}

export function placesWithEvents(places: Place[] = loadPlaces()): Place[] {
  return places.filter((place) => place.links.some((link) => link.kind === "events"));
}

/** Places whose events the app reads itself (an events link with a feed). */
export function placesWithEventFeeds(places: Place[] = loadPlaces()): Place[] {
  return places.filter((place) => place.links.some((link) => link.kind === "events" && link.feedUrl));
}

export function findPlace(id: string, places: Place[] = loadPlaces()): Place | undefined {
  return places.find((place) => place.id === id);
}

export { placeId };
