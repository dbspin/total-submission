/**
 * Fills a throwaway database for scripts/screenshots.sh: sample data, setup
 * already done, and the look and theme asked for. Refuses to run on ./data or
 * an installed copy.
 */
import os from "node:os";

const dir = process.env.TOTAL_SUBMISSION_DATA_DIR ?? "";
if (!dir.startsWith(os.tmpdir()) || process.env.TOTAL_SUBMISSION_DB) {
  console.error("screenshot-data only fills a temporary data folder.");
  process.exit(1);
}

const { closeDb, getDb } = await import("../src/server/db");
const { loadSampleData } = await import("../src/server/sample/sample-data");
const { setSetting } = await import("../src/server/settings");
const { DISCLAIMER_SETTING } = await import("../src/lib/disclaimer");
const { THEME_KEY } = await import("../src/lib/theme");

getDb();
loadSampleData();
const now = new Date().toISOString();
setSetting("profile.completed_at", now);
setSetting(DISCLAIMER_SETTING, now);
setSetting("ui.look", process.env.LOOK === "calm" || process.env.LOOK === "field" ? "field" : "loud");
setSetting(THEME_KEY, process.env.THEME === "dark" ? "dark" : "light");
closeDb();
