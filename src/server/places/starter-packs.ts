import usPack from "../../../packs/us-national.json";
import nordicsPack from "../../../packs/europe-nordics.json";
import beneluxFrancePack from "../../../packs/europe-benelux-france.json";
import { parsePack, type Place } from "@/lib/places";

/**
 * Starter packs that ship inside the app. They are the same files as in the
 * repository's `packs/` folder, read through the same gate (`parsePack`) as a
 * pack someone shares, so nothing here is trusted more than an imported file.
 */
export type StarterPack = {
  id: string;
  title: string;
  blurb: string;
  places: Place[];
};

const SOURCES: Array<{ id: string; blurb: string; json: unknown }> = [
  {
    id: "us-national",
    blurb: "US federal funding and jobs, plus well-known arts, film and documentary funders.",
    json: usPack,
  },
  {
    id: "europe-nordics",
    blurb: "Film institutes and arts funders in Denmark, Sweden, Norway, Finland and Iceland, plus EU-wide programmes.",
    json: nordicsPack,
  },
  {
    id: "europe-benelux-france",
    blurb: "Funders and film bodies in the Netherlands, Belgium, Luxembourg and France, plus EU-wide programmes.",
    json: beneluxFrancePack,
  },
];

export function listStarterPacks(): StarterPack[] {
  const packs: StarterPack[] = [];
  for (const source of SOURCES) {
    const parsed = parsePack(JSON.stringify(source.json));
    if (!parsed.ok || parsed.places.length === 0) continue;
    packs.push({
      id: source.id,
      title: parsed.title ?? source.id,
      blurb: source.blurb,
      places: parsed.places,
    });
  }
  return packs;
}

export function findStarterPack(id: string): StarterPack | undefined {
  return listStarterPacks().find((pack) => pack.id === id);
}
