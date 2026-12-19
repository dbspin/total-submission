import { AddPlaceDialog } from "@/components/add-place-dialog";
import { COUNTRY_CODES_OFFERED, countryLabel, type PlaceLinkKind } from "@/lib/places";
import { listStarterPacks } from "@/server/places/starter-packs";

/** Server wrapper: hands the starter pack list to the "+ place" dialog. */
export function AddPlaceShortcut({
  tab,
  kind,
  notice,
}: {
  tab: "/research" | "/jobs" | "/events";
  kind: PlaceLinkKind;
  notice?: string;
}) {
  const packs = listStarterPacks().map((pack) => ({ id: pack.id, title: pack.title }));
  const countries = [...COUNTRY_CODES_OFFERED]
    .map((code) => ({ code, label: countryLabel(code) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return <AddPlaceDialog tab={tab} kind={kind} packs={packs} countries={countries} notice={notice} />;
}
