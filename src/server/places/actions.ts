"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  cleanPlace,
  cleanUrl,
  PLACE_LINK_KINDS,
  parsePack,
  validTimeZone,
  MAX_LINKS_PER_PLACE,
  type Place,
  type PlaceLinkKind,
} from "@/lib/places";
import { getDb } from "../db";
import { sources } from "../db/schema";
import { runEventSource } from "../events/run";
import { runJobBoard } from "../jobs/run";
import { runSource } from "../scrapers/run";
import { findStarterPack } from "./starter-packs";
import { findPlace, loadPlaces, mergePlaces, removePlace, upsertPlace } from "./store";

function done(message: string, back?: string): never {
  revalidatePath("/", "layout");
  if (back) redirect(`${back}?places=${encodeURIComponent(message.slice(0, 300))}`);
  redirect(`/settings?places=${encodeURIComponent(message.slice(0, 300))}#places`);
}

/** Tabs that offer the quick "+ place" dialog; anything else goes back to Settings. */
const RETURN_TABS = ["/research", "/jobs", "/events"];
function returnTo(formData: FormData): string | undefined {
  const back = field(formData, "return_to");
  return RETURN_TABS.includes(back) ? back : undefined;
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

/** Adds a place (name + country), optionally with a first link. */
export async function addPlaceAction(formData: FormData): Promise<void> {
  const back = returnTo(formData);
  const links = [];
  const url = field(formData, "url");
  if (url.trim()) {
    links.push({
      kind: field(formData, "kind"),
      label: field(formData, "label"),
      url,
      feedUrl: field(formData, "feedUrl") || undefined,
    });
  }
  const cleaned = cleanPlace({
    name: field(formData, "name"),
    country: field(formData, "country"),
    timeZone: field(formData, "timeZone"),
    searchWords: field(formData, "searchWords"),
    links,
  });
  if (!cleaned) done("Give the place a name and pick its country.", back);
  if (url.trim() && cleaned.place.links.length === 0) {
    done("That link wasn't a web address starting with http:// or https://, so nothing was added.", back);
  }
  if (findPlace(cleaned.place.id)) done(`${cleaned.place.name} is already in your places. Add links to it instead.`, back);
  upsertPlace(cleaned.place);
  done(`Added ${cleaned.place.name}.`, back);
}

/** Adds one link to an existing place. */
export async function addPlaceLinkAction(formData: FormData): Promise<void> {
  const place = findPlace(field(formData, "place"));
  if (!place) done("That place no longer exists.");
  if (place.links.length >= MAX_LINKS_PER_PLACE) done(`A place can hold ${MAX_LINKS_PER_PLACE} links.`);
  const kind = PLACE_LINK_KINDS.find((candidate) => candidate === field(formData, "kind")) as PlaceLinkKind | undefined;
  const url = cleanUrl(field(formData, "url"));
  if (!kind || !url) done("Pick what the link is for and paste a web address starting with http:// or https://.");
  const feedRaw = field(formData, "feedUrl").trim();
  const feedUrl = feedRaw ? cleanUrl(feedRaw) : null;
  if (feedRaw && !feedUrl) done("The feed address must start with http:// or https://.");

  const next: Place = {
    ...place,
    links: [
      ...place.links,
      {
        id: `l${Date.now().toString(36)}`,
        kind,
        label: field(formData, "label").trim().slice(0, 80) || `${kind} in ${place.name}`,
        url,
        ...(feedUrl ? { feedUrl } : {}),
      },
    ],
  };
  // Run it through the same gate as every import.
  const cleaned = cleanPlace(next);
  if (!cleaned) done("That link couldn't be saved.");
  upsertPlace({ ...cleaned.place, id: place.id });
  done(`Added a ${kind} link to ${place.name}.`);
}

export async function removePlaceLinkAction(formData: FormData): Promise<void> {
  const place = findPlace(field(formData, "place"));
  if (!place) done("That place no longer exists.");
  upsertPlace({ ...place, links: place.links.filter((link) => link.id !== field(formData, "link")) });
  done("Removed the link.");
}

/** A place's time zone and feed words, saved as you leave the field. */
export async function updatePlaceAction(formData: FormData): Promise<{ error?: string }> {
  const place = findPlace(field(formData, "place"));
  if (!place) return { error: "That place no longer exists." };
  const zoneText = field(formData, "timeZone").trim();
  const zone = zoneText ? validTimeZone(zoneText) : null;
  const words = field(formData, "searchWords").trim().slice(0, 200);
  const { timeZone: previousZone, searchWords: _words, ...rest } = place;
  // A zone the app doesn't know leaves the old one in place; the words still save.
  const keep = zoneText ? (zone ?? previousZone) : undefined;
  upsertPlace({ ...rest, ...(keep ? { timeZone: keep } : {}), ...(words ? { searchWords: words } : {}) });
  revalidatePath("/", "layout");
  return zoneText && !zone
    ? { error: `“${zoneText}” isn't a time zone the app knows. Try something like Europe/Lisbon.` }
    : {};
}

export async function removePlaceAction(formData: FormData): Promise<void> {
  const place = findPlace(field(formData, "place"));
  if (place) removePlace(place.id);
  done(place ? `Removed ${place.name}, its links and what they found.` : "That place no longer exists.");
}

/** Reads one link's feed right now, so a typo shows up straight away. */
export async function checkPlaceLinkAction(formData: FormData): Promise<void> {
  const sourceId = field(formData, "source");
  const source = getDb().select().from(sources).where(eq(sources.id, sourceId)).get();
  if (!source || !source.id.startsWith("place:")) done("That link no longer exists.");
  if (!source.adapterKey) done("That link has no feed, so there is nothing to read. Open it in the browser.");

  let message: string;
  if (source.kind === "job_board") {
    const result = await runJobBoard(source, { force: true });
    message = result.status === "error" ? `Check failed: ${result.error}` : `Read ${result.found} job adverts.`;
  } else if (source.kind === "event_listing") {
    const result = await runEventSource(source, { force: true });
    message = result.status === "error" ? `Check failed: ${result.error}` : `Read ${result.found} events.`;
  } else {
    const result = await runSource(source, { force: true, quiet: true });
    message = result.status === "error" ? `Check failed: ${result.error}` : `Read ${result.found} items.`;
  }
  done(`${source.name}: ${message}`.slice(0, 300));
}

/** Adds one of the starter packs that come with the app (Settings → My places). */
export async function addStarterPackAction(formData: FormData): Promise<void> {
  const back = returnTo(formData);
  const pack = findStarterPack(field(formData, "pack"));
  if (!pack) done("Choose a starter pack first.", back);
  const result = mergePlaces(pack.places);
  done(
    result.addedPlaces + result.addedLinks === 0
      ? `“${pack.title}”: you already have everything in this pack.`
      : `“${pack.title}”: added ${result.addedPlaces} place(s) and ${result.addedLinks} link(s). Use Check on a feed to test it.`,
    back,
  );
}

/** Imports a places pack someone shared. Existing places only gain what they lack. */
export async function importPlacesPackAction(formData: FormData): Promise<void> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) done("Choose a places pack file first.");
  const parsed = parsePack(await file.text());
  if (!parsed.ok) done(parsed.error);
  if (parsed.places.length === 0) done("That pack has no usable places in it.");
  const result = mergePlaces(parsed.places);
  const skipped = parsed.problems.length > 0 ? ` ${parsed.problems.length} item(s) were skipped.` : "";
  const label = parsed.title ? `“${parsed.title}”: ` : "";
  done(
    result.addedPlaces + result.addedLinks === 0
      ? `${label}you already have everything in this pack.${skipped}`
      : `${label}added ${result.addedPlaces} place(s) and ${result.addedLinks} link(s).${skipped}`,
  );
}

