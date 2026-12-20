/**
 * Smoke test: a person's settings survive an app update.
 *
 * An update swaps the app, never the data folder. On the next start the app runs
 * migrations and writes DEFAULT_SETTINGS with "do nothing if it exists". This
 * test plays that out on a throwaway database: choices made by an older build
 * must come back unchanged, and a key an older build never wrote must get a safe
 * default. It also pins every country code that has ever shipped in setup.
 *
 *   npm run smoke:settings
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-settings-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { settings } = await import("../src/server/db/schema");
const { DEFAULT_SETTINGS } = await import("../src/server/db/seed-data");
const { getSetting, setSetting } = await import("../src/server/settings");
const { loadProfile } = await import("../src/server/profile");
const { COUNTRY_CODES } = await import("../src/lib/profile-options");
const { eq } = await import("drizzle-orm");
const { THEME_KEY, normalizeTheme } = await import("../src/lib/theme");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

/** Codes offered by any released build. Add to this list, never remove from it. */
const EVER_SHIPPED = ["IE", "GB", "DE", "FR", "GE", "US"];
for (const code of EVER_SHIPPED) {
  check(`country ${code} is still offered in setup`, (COUNTRY_CODES as string[]).includes(code));
}

ensureDataDirs();
getDb();

// What an older build left behind: a finished profile, a changed default, a place.
setSetting("profile.focus", "film,writing");
setSetting("profile.countries", "IE,GB,US");
setSetting("profile.jobs", "no");
setSetting("profile.completed_at", "2026-12-01T10:00:00.000Z");
setSetting("jobs.min_score", "55");
setSetting(THEME_KEY, "dark");
setSetting("events.min_score", "70");
setSetting("places.list", JSON.stringify([{ id: "chicago", name: "Chicago", country: "US" }]));
getDb().delete(settings).where(eq(settings.key, "updates.auto_check")).run(); // a key this "old build" never had

// "Update": close and start again, which re-runs migrations and the seed.
closeDb();
getDb();

const profile = loadProfile();
check("art forms kept", profile.focus.join(",") === "film,writing", profile.focus.join(","));
check("countries kept, US included", profile.countries.join(",") === "IE,GB,US", profile.countries.join(","));
check("jobs answer kept", profile.wantsJobs === false);
check("setup is not asked again", profile.completedAt === "2026-12-01T10:00:00.000Z");
check("a changed default is not reset", getSetting("jobs.min_score", "") === "55");
check("another changed default is not reset", getSetting("events.min_score", "") === "70");
check("theme choice kept", normalizeTheme(getSetting(THEME_KEY, "")) === "dark");
check("a missing or unknown theme means follow the system", normalizeTheme(undefined) === "system" && normalizeTheme("sepia") === "system");
check("My places kept", getSetting("places.list", "").includes("Chicago"));
check("a new key gets its safe default", getSetting("updates.auto_check", "") === "true");

// Running the seed again must not touch anything either.
closeDb();
getDb();
check("a second start changes nothing", getSetting("jobs.min_score", "") === "55" && loadProfile().countries.length === 3);

// Every default is a plain string, so an absent key is never a crash.
check(
  "every default is a string",
  Object.values(DEFAULT_SETTINGS).every((value) => typeof value === "string"),
);

// A built-in source that moved is corrected on an existing install.
{
  const { ensureSeedData } = await import("../src/server/db/seed");
  const { sources } = await import("../src/server/db/schema");
  const read = () => getDb().select().from(sources).where(eq(sources.id, "coimisiun-na-mean")).get();
  getDb().update(sources).set({ url: "https://www.cnam.ie/", disciplines: ["tv"] }).where(eq(sources.id, "coimisiun-na-mean")).run();
  ensureSeedData(getDb());
  check("Sound & Vision source gets the new address and radio tag", !!read()?.url.includes("sound-vision") && !!read()?.disciplines.includes("radio"));
  getDb().update(sources).set({ url: "https://example.org/mine" }).where(eq(sources.id, "coimisiun-na-mean")).run();
  ensureSeedData(getDb());
  check("a changed address is left alone", read()?.url === "https://example.org/mine");
}

// Only switched-on job categories and chosen countries are listed.
{
  const { loadMatchConfig, scoreJob } = await import("../src/server/jobs/match");
  setSetting("jobs.locations", "IE");
  setSetting("jobs.categories", JSON.stringify([{ id: "development_production", enabled: false }]));
  const config = loadMatchConfig();
  const score = (title: string, country = "IE") => scoreJob({ title, country, boardFocus: "arts" }, config).score;
  check("a switched-off role is hidden, even on an arts board", score("Assistant Producer") === 0);
  check("a role in no category is hidden", score("Box Office Assistant") === 0);
  check("a switched-on role is listed", score("Script Editor") >= 40);
  check("a role in a country not chosen is hidden", score("Script Editor", "GE") === 0);
}

// Mac notifications: an old stored "on" is switched off once, then the person's choice stays.
{
  const { ensureSeedData } = await import("../src/server/db/seed");
  const { notify, flushDesktopNotifications } = await import("../src/server/notify");
  getDb().delete(settings).where(eq(settings.key, "notifications.defaults_version")).run();
  setSetting("notifications.desktop", "true");
  ensureSeedData(getDb());
  check("the old on-by-default is switched off", getSetting("notifications.desktop", "") === "false");
  setSetting("notifications.desktop", "true");
  ensureSeedData(getDb());
  check("turning them on sticks", getSetting("notifications.desktop", "") === "true");

  const sent: string[] = [];
  const send = (title: string) => void sent.push(title);
  const flush = (minutes: number) => flushDesktopNotifications(new Date(Date.now() + minutes * 60_000), send);
  for (const title of ["One", "Two", "Three"]) notify({ kind: "info", title });
  flush(0);
  check("nothing is sent while a check may still be adding", sent.length === 0);
  flush(3);
  check("several arrive as one", sent.length === 1 && sent[0] === "3 new notifications", sent.join(" | "));
  notify({ kind: "info", title: "Four" });
  flush(10);
  check("no second one within the hour", sent.length === 1);
  flush(70);
  check("it follows after the hour", sent.length === 2 && sent[1] === "Four", sent.join(" | "));
  setSetting("notifications.desktop", "false");
  notify({ kind: "info", title: "Five" });
  flush(200);
  check("nothing while switched off", sent.length === 2);
}

closeDb();
if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall settings checks passed");
