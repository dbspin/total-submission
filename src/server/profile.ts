import { count } from "drizzle-orm";

import { notSample } from "@/server/sample/sample-data";
import { getDb } from "./db";
import { applications, projects, type Discipline } from "./db/schema";
import { getSetting, setSetting } from "./settings";
import { loadPlaces, placeCountries, placesWithEvents } from "./places/store";
import { countryLabel } from "@/lib/places";
import {
  COUNTRY_CODES,
  EVENT_COUNTRIES,
  FOCUS_AREAS,
  FOCUS_IDS,
  PROFILE_COUNTRIES,
  type FocusAreaId,
  type ProfileCountry,
} from "@/lib/profile-options";

/**
 * The person's profile, chosen in the first-run setup (/welcome) and changed
 * later in Settings → Your profile.
 *
 * It decides what the app shows and where: Research and Focus only show calls
 * in the person's art forms and countries, the Jobs tab disappears for someone
 * not looking for work, and Events only shows for Ireland or Germany (Dublin
 * and Berlin are the only cities it lists).
 *
 * Nothing here deletes or stops collecting anything: it is a lens. Research has
 * a "show everything" switch, and search always looks everywhere.
 */

export {
  COUNTRY_CODES,
  EVENT_COUNTRIES,
  FOCUS_AREAS,
  FOCUS_IDS,
  JOB_BOARD_COUNTRIES,
  PROFILE_COUNTRIES,
  type FocusAreaId,
  type ProfileCountry,
} from "@/lib/profile-options";

const KEYS = {
  focus: "profile.focus",
  countries: "profile.countries",
  jobs: "profile.jobs",
  completed: "profile.completed_at",
} as const;

/** Built-in countries plus the countries of the person's places. */
export function allowedCountryCodes(): string[] {
  return [...COUNTRY_CODES, ...placeCountries().filter((code) => !COUNTRY_CODES.includes(code as ProfileCountry))];
}

/** The choices for "where do you apply": built in, then the person's own. */
export function countryChoices(): Array<{ code: string; label: string; note: string }> {
  const builtIn = PROFILE_COUNTRIES.map((country) => ({
    code: country.code as string,
    label: country.label as string,
    note: country.note as string,
  }));
  const extra = new Map<string, string[]>();
  for (const place of loadPlaces()) {
    if (builtIn.some((country) => country.code === place.country)) continue;
    extra.set(place.country, [...(extra.get(place.country) ?? []), place.name]);
  }
  return [
    ...builtIn,
    ...[...extra].map(([code, names]) => ({
      code,
      label: countryLabel(code),
      note: `Your places: ${names.join(", ")}`,
    })),
  ];
}

export type Profile = {
  /** Empty means every art form. */
  focus: FocusAreaId[];
  /** Empty means every country. Built-in codes plus the countries of My places. */
  countries: string[];
  /** null: never answered, so nothing is hidden. */
  wantsJobs: boolean | null;
  completedAt: string | null;
};

function list<T extends string>(raw: string, allowed: readonly T[]): T[] {
  const wanted = new Set(raw.split(",").map((value) => value.trim()));
  return allowed.filter((value) => wanted.has(value));
}

export function loadProfile(): Profile {
  try {
    const jobs = getSetting(KEYS.jobs, "");
    return {
      focus: list(getSetting(KEYS.focus, ""), FOCUS_IDS),
      countries: list(getSetting(KEYS.countries, ""), allowedCountryCodes()),
      wantsJobs: jobs === "yes" ? true : jobs === "no" ? false : null,
      completedAt: getSetting(KEYS.completed, "") || null,
    };
  } catch {
    return { focus: [], countries: [], wantsJobs: null, completedAt: null };
  }
}

export function saveProfile(profile: Omit<Profile, "completedAt">): void {
  setSetting(KEYS.focus, profile.focus.join(","));
  setSetting(KEYS.countries, profile.countries.join(","));
  setSetting(
    KEYS.jobs,
    profile.wantsJobs === null ? "" : profile.wantsJobs ? "yes" : "no",
  );
  setSetting(KEYS.completed, new Date().toISOString());
}

/** Marks setup as seen without choosing anything, so it stops appearing. */
export function skipProfileSetup(): void {
  if (!getSetting(KEYS.completed, ""))
    setSetting(KEYS.completed, new Date().toISOString());
}

/**
 * A brand-new install: setup never finished and nothing of the person's in the
 * app yet. Existing installs get a banner on Focus instead of a redirect.
 */
export function needsFirstRunSetup(): boolean {
  try {
    if (getSetting(KEYS.completed, "")) return false;
    const db = getDb();
    const projectCount =
      db.select({ value: count() }).from(projects).where(notSample(projects.id)).get()?.value ?? 0;
    const applicationCount =
      db.select({ value: count() }).from(applications).where(notSample(applications.id)).get()?.value ?? 0;
    return projectCount === 0 && applicationCount === 0;
  } catch {
    return false;
  }
}

export function profileUnset(): boolean {
  return !loadProfile().completedAt;
}

/* ------------------------------------------------------------------ */
/* Scope: what the profile lets through                                */
/* ------------------------------------------------------------------ */

export type Scope = {
  disciplines: Set<Discipline> | null;
  countries: Set<string> | null;
  /** Only sources from this place (an id from My places). */
  place?: string | null;
};

export const EVERYTHING: Scope = { disciplines: null, countries: null };

export function disciplinesFor(
  focus: readonly FocusAreaId[],
): Set<Discipline> | null {
  if (focus.length === 0) return null;
  const set = new Set<Discipline>(["multidisciplinary"]);
  for (const area of FOCUS_AREAS) {
    if (focus.includes(area.id))
      for (const discipline of area.disciplines) set.add(discipline);
  }
  return set;
}

export function profileScope(profile: Profile = loadProfile()): Scope {
  return {
    disciplines: disciplinesFor(profile.focus),
    countries: profile.countries.length > 0 ? new Set(profile.countries) : null,
  };
}

export function scopeIsNarrowed(scope: Scope): boolean {
  return scope.disciplines !== null || scope.countries !== null || !!scope.place;
}

function overlaps(
  list: readonly string[] | null | undefined,
  wanted: Set<string>,
): boolean {
  // No tags at all means "not sure", which is safer to show than to hide.
  if (!list || list.length === 0) return true;
  return list.some((value) => wanted.has(value));
}

type SourceLike = {
  disciplines?: readonly string[] | null;
  country?: string | null;
  configJson?: Record<string, string> | null;
};

/** A source (funder, festival, publisher...) against the profile. */
export function sourceInScope(
  scope: Scope,
  source:
    | SourceLike
    | null
    | undefined,
): boolean {
  if (scope.place && source?.configJson?.place !== scope.place) return false;
  if (!source) return true;
  // A place the person added is wanted whatever their country ticks say.
  if (
    scope.countries &&
    source.country &&
    !source.configJson?.place &&
    !scope.countries.has(source.country)
  )
    return false;
  if (
    scope.disciplines &&
    !overlaps(source.disciplines, scope.disciplines as Set<string>)
  )
    return false;
  return true;
}

/**
 * A call against the profile. Its own art forms win; untagged calls fall back
 * to their source's. Calls captured by hand with no source always show.
 */
export function opportunityInScope(
  scope: Scope,
  opportunity: { disciplines?: readonly string[] | null },
  source: SourceLike | null | undefined,
): boolean {
  if (scope.place && source?.configJson?.place !== scope.place) return false;
  if (
    scope.countries &&
    source?.country &&
    !source.configJson?.place &&
    !scope.countries.has(source.country)
  )
    return false;
  if (!scope.disciplines) return true;
  if (opportunity.disciplines && opportunity.disciplines.length > 0) {
    return overlaps(opportunity.disciplines, scope.disciplines as Set<string>);
  }
  return overlaps(source?.disciplines, scope.disciplines as Set<string>);
}

/* ------------------------------------------------------------------ */
/* Which sections show                                                 */
/* ------------------------------------------------------------------ */

export type SectionId =
  | "focus"
  | "research"
  | "projects"
  | "jobs"
  | "apply"
  | "events"
  | "activity";

export function hiddenSections(profile: Profile = loadProfile()): SectionId[] {
  const hidden: SectionId[] = [];
  if (profile.wantsJobs === false) hidden.push("jobs");
  const eventPlaceCountries = placesWithEvents().map((place) => place.country);
  if (
    profile.countries.length > 0 &&
    !profile.countries.some(
      (code) => EVENT_COUNTRIES.includes(code) || eventPlaceCountries.includes(code),
    )
  ) {
    hidden.push("events");
  }
  return hidden;
}

export function describeScope(profile: Profile = loadProfile()): string {
  const focus =
    profile.focus.length === 0
      ? "every art form"
      : FOCUS_AREAS.filter((area) => profile.focus.includes(area.id))
          .map((area) => area.label.toLowerCase())
          .join(", ");
  const countries =
    profile.countries.length === 0
      ? "every country"
      : countryChoices().filter((country) =>
          profile.countries.includes(country.code),
        )
          .map((country) => country.label)
          .join(", ");
  return `${focus} · ${countries}`;
}
