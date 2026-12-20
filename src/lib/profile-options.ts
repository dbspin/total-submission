import type { Discipline } from "@/server/db/schema";

/**
 * The choices offered by the first-run setup and Settings → Your profile.
 * Kept free of server code so the setup's client component can use them.
 */

export const FOCUS_AREAS = [
  {
    id: "film",
    label: "Film & screen",
    blurb: "Features, shorts, documentary, TV and animation",
    disciplines: ["film", "tv", "documentary", "animation", "radio"],
    jobCategories: [
      "screenwriting",
      "directing",
      "development_production",
      "festival_programming",
      "camera",
      "post_production",
      "sound",
    ],
  },
  {
    id: "writing",
    label: "Writing",
    blurb: "Fiction, poetry, non-fiction and literary magazines",
    disciplines: ["literature", "poetry", "fiction", "nonfiction", "radio"],
    jobCategories: ["screenwriting", "teaching"],
  },
  {
    id: "visual",
    label: "Fine & visual art",
    blurb: "Painting, sculpture, photography, installation, studios",
    disciplines: ["visual"],
    jobCategories: ["festival_programming", "teaching", "arts_admin"],
  },
  {
    id: "theatre",
    label: "Theatre & performance",
    blurb: "Plays, dance, live art and performance",
    disciplines: ["theatre", "radio"],
    jobCategories: [
      "directing",
      "development_production",
      "teaching",
      "arts_admin",
    ],
  },
  {
    id: "music",
    label: "Music & sound",
    blurb: "Composition, sound art, radio and recording",
    disciplines: ["music", "radio"],
    jobCategories: ["sound", "teaching"],
  },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  blurb: string;
  disciplines: readonly Discipline[];
  jobCategories: readonly string[];
}>;

export type FocusAreaId = (typeof FOCUS_AREAS)[number]["id"];

/**
 * The countries offered in the first-run setup and Settings → Your profile.
 * To offer another country, add one line here (ISO 3166 code, label, note):
 * the wizard, Settings and the profile's filter all read this list. Never
 * remove or rename a code once shipped: people have it saved in `profile.countries`
 * (scripts/settings-carryover-smoke.ts fails if one disappears).
 * Job boards cover IE, GB, DE and GE; the rest rely on My places.
 */
export const PROFILE_COUNTRIES = [
  {
    code: "IE",
    label: "Ireland",
    note: "Arts Council, Screen Ireland, county arts offices",
  },
  { code: "GB", label: "UK", note: "Including Northern Ireland" },
  {
    code: "US",
    label: "United States",
    note: "No built-in sources yet: add your cities and funders under My places",
  },
  { code: "DE", label: "Germany", note: "Berlin and German-language boards" },
  { code: "FR", label: "France", note: "Paris residencies" },
  { code: "GE", label: "Georgia", note: "Tbilisi and Batumi job boards" },
] as const;

export type ProfileCountry = (typeof PROFILE_COUNTRIES)[number]["code"];

/** Job boards exist for these; France only has research sources, the US none yet. */
export const JOB_BOARD_COUNTRIES: readonly string[] = ["IE", "GB", "DE", "GE"];
/** The Events tab lists Dublin and Berlin only. */
export const EVENT_COUNTRIES: readonly string[] = ["IE", "DE"];

export const FOCUS_IDS = FOCUS_AREAS.map((area) => area.id) as FocusAreaId[];
export const COUNTRY_CODES = PROFILE_COUNTRIES.map(
  (country) => country.code,
) as ProfileCountry[];

/** Job categories worth ticking for a set of art forms (ids from jobs/categories.ts). */
export function jobCategoriesFor(focus: readonly string[]): string[] {
  const areas =
    focus.length === 0
      ? FOCUS_AREAS
      : FOCUS_AREAS.filter((area) => focus.includes(area.id));
  return [...new Set(areas.flatMap((area) => [...area.jobCategories]))];
}
