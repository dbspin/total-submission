import { buildPack } from "@/lib/places";
import { loadPlaces } from "@/server/places/store";

export const dynamic = "force-dynamic";

/**
 * Downloads My places as a pack file. `?place=<id>` (repeatable) picks some;
 * with none, every place is saved. A pack holds names, countries, links and
 * feed addresses only: nothing about you, and no results the links found.
 */
export function GET(request: Request): Response {
  const url = new URL(request.url);
  const chosen = new Set(url.searchParams.getAll("place"));
  const places = loadPlaces().filter((place) => chosen.size === 0 || chosen.has(place.id));
  const pack = buildPack(places, url.searchParams.get("title")?.slice(0, 120) || undefined);
  const name = places.length === 1 ? `places-${places[0].id}.json` : "places-pack.json";

  return new Response(`${JSON.stringify(pack, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}
