/**
 * Smoke test: the submitted celebration's settings are safe.
 * Defaults are on, an old data folder gets them, a switched-off choice survives a restart,
 * and the two settings stay on one computer (never synced).
 *
 *   npm run smoke:celebration
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-celebration-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { getSetting, setSetting } = await import("../src/server/settings");
const { isSyncedSetting } = await import("../src/server/sync/engine");
const { CELEBRATION_KEY, SOUND_KEY, settingOn } = await import("../src/lib/celebrate");

let failures = 0;
const check = (label: string, ok: boolean) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};

ensureDataDirs();
getDb();
check("sound is on by default", settingOn(getSetting(SOUND_KEY, "")));
check("celebration is on by default", settingOn(getSetting(CELEBRATION_KEY, "")));
check("a missing or odd value means on", settingOn(undefined) && settingOn("") && settingOn("yes"));
check("only the word false switches it off", !settingOn("false"));

setSetting(SOUND_KEY, "false");
closeDb();
getDb();
check("sound off survives a restart", !settingOn(getSetting(SOUND_KEY, "")));
check("celebration stays on", settingOn(getSetting(CELEBRATION_KEY, "")));
check("neither setting syncs between computers", !isSyncedSetting(SOUND_KEY) && !isSyncedSetting(CELEBRATION_KEY));

closeDb();
if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall celebration checks passed");
