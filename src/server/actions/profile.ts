"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { findStarterPack } from "../places/starter-packs";
import { mergePlaces } from "../places/store";
import { clearSampleData, loadSampleData } from "../sample/sample-data";
import { setFocusKinds } from "../focus/service";
import { DEFAULT_JOB_CATEGORIES, type CategoryOverride } from "../jobs/categories";
import { rescoreAllJobs } from "../jobs/match";
import { getSetting, setSetting } from "../settings";
import {
  allowedCountryCodes,
  FOCUS_IDS,
  JOB_BOARD_COUNTRIES,
  hiddenSections,
  loadProfile,
  saveProfile,
  skipProfileSetup,
} from "../profile";
import { parseOverrides } from "../jobs/categories";

/**
 * Saves the profile from the first-run setup or Settings → Your profile, and
 * carries it into the settings the rest of the app already reads: which job
 * boards and categories are searched, which Focus kinds show, and whether
 * event listings are checked.
 */
/**
 * Stores the profile answers and what follows from them. From Settings, where
 * every click saves, only what actually changed is carried through, so ticking an
 * art form doesn't undo choices made under Job search or on the Focus page.
 */
function applyProfile(formData: FormData, onlyChanges: boolean): void {
  const focus = FOCUS_IDS.filter((id) => formData.getAll("focus").includes(id));
  const countries = allowedCountryCodes().filter((code) => formData.getAll("countries").includes(code));
  const jobsAnswer = String(formData.get("jobs") ?? "");
  const wantsJobs = jobsAnswer === "yes" ? true : jobsAnswer === "no" ? false : null;
  const before = loadProfile();

  saveProfile({ focus, countries, wantsJobs });

  const differs = (a: readonly string[], b: readonly string[]) => [...a].sort().join() !== [...b].sort().join();
  const wantChanged = !onlyChanges || (before.wantsJobs ?? true) !== (wantsJobs ?? true);
  const countriesChanged = !onlyChanges || differs(before.countries, countries);
  const focusChanged = !onlyChanges || differs(before.focus, focus);

  // Jobs: boards and categories follow the answers.
  if (wantsJobs === false && wantChanged) {
    setSetting("jobs.enabled", "false");
  } else if (wantsJobs === true && (wantChanged || countriesChanged)) {
    if (wantChanged) setSetting("jobs.enabled", "true");
    const boardCountries = countries.filter((code) => JOB_BOARD_COUNTRIES.includes(code));
    if (boardCountries.length > 0) setSetting("jobs.locations", boardCountries.join(","));

    const chosen = new Set(formData.getAll("job_categories").map(String));
    if (formData.has("job_categories_shown")) {
      // Keep any keyword edits made in Settings; only the on/off changes.
      const existing = new Map(parseOverrides(getSetting("jobs.categories", "")).map((entry) => [entry.id, entry]));
      const overrides: CategoryOverride[] = [];
      for (const category of DEFAULT_JOB_CATEGORIES) {
        const enabled = chosen.has(category.id);
        const override: CategoryOverride = { id: category.id, terms: existing.get(category.id)?.terms };
        if (!override.terms) delete override.terms;
        if (enabled !== category.enabled) override.enabled = enabled;
        if (override.enabled !== undefined || override.terms) overrides.push(override);
      }
      setSetting("jobs.categories", JSON.stringify(overrides));
    }
    rescoreAllJobs();
  }

  // Focus: festivals are film's, writing calls are writing's, jobs only if wanted.
  const kinds = ["residency", "funding"];
  if (focus.length === 0 || focus.includes("film")) kinds.push("festival");
  if (focus.length === 0 || focus.includes("writing")) kinds.push("writing");
  if (wantsJobs !== false) kinds.push("jobs");
  if (focusChanged || wantChanged) setFocusKinds(kinds);

  // Starter packs ticked in first-run setup add their places (never remove any).
  for (const id of formData.getAll("starter_packs").map(String)) {
    const pack = findStarterPack(id);
    if (pack) mergePlaces(pack.places);
  }

  // Events list Dublin and Berlin only: no point checking them for anyone else.
  const eventsHidden = hiddenSections({ focus, countries, wantsJobs, completedAt: null }).includes("events");
  const wasHidden = hiddenSections(before).includes("events");
  if (eventsHidden) setSetting("events.enabled", "false");
  else if (wasHidden) setSetting("events.enabled", "true");

  revalidatePath("/", "layout");
}

/** First-run setup: save every answer, then move on to the import step. */
export async function saveProfileAction(formData: FormData): Promise<void> {
  applyProfile(formData, false);
  redirect("/welcome?step=import");
}

/** Settings → Your profile, saved on each click. */
export async function saveProfileSettingsAction(formData: FormData): Promise<void> {
  applyProfile(formData, true);
}

/** "Skip for now" on the first-run setup: nothing is narrowed, and it stops appearing. */
export async function skipSetupAction(): Promise<void> {
  skipProfileSetup();
  revalidatePath("/", "layout");
  redirect("/focus");
}

/** Adds the fictional sample data, so a new person can look around. */
export async function loadSampleDataAction(formData: FormData): Promise<void> {
  loadSampleData();
  revalidatePath("/", "layout");
  const back = String(formData.get("return_to") ?? "");
  redirect(back === "welcome" ? "/focus" : "/settings?sample=Sample+data+added.+Clear+it+any+time+from+the+banner+or+here.#sample");
}

/** Removes exactly the sample data and nothing the person made. */
export async function clearSampleDataAction(formData: FormData): Promise<void> {
  clearSampleData();
  revalidatePath("/", "layout");
  const back = String(formData.get("return_to") ?? "");
  redirect(back === "settings" ? "/settings?sample=Sample+data+cleared.#sample" : "/focus");
}
