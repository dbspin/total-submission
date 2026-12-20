/**
 * Every offline check in one quiet run: typecheck, the parser checks and all
 * the `smoke*` scripts in package.json. Prints one line per check and the output
 * of failures only. Each runs on its own throwaway data folder, so nothing in
 * ./data or the installed app is touched.
 *
 *   npm run check                 # everything
 *   npm run check settings sync   # only the checks whose names contain these
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const { scripts } = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
const wanted = process.argv.slice(2);
const names = Object.keys(scripts)
  .filter((name) => name === "typecheck" || /^smoke(:|$)/.test(name) || /^(events|training):check$/.test(name))
  .filter((name) => wanted.length === 0 || wanted.some((part) => name.includes(part)));

if (names.length === 0) {
  console.error(`No check matches: ${wanted.join(" ")}`);
  process.exit(1);
}

let failed = 0;
for (const name of names) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ts-check-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    TOTAL_SUBMISSION_DATA_DIR: dir,
    TOTAL_SUBMISSION_DOCUMENTS_DIR: path.join(dir, "docs"),
  };
  delete env.TOTAL_SUBMISSION_DB; // it would override the throwaway folder
  const run = spawnSync("npm", ["run", "--silent", name], { env, encoding: "utf8", timeout: 300_000 });
  rmSync(dir, { recursive: true, force: true });
  const ok = run.status === 0;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) {
    failed++;
    console.log(`${run.stdout ?? ""}${run.stderr ?? ""}${run.error ?? ""}`.trim().split("\n").slice(-40).join("\n"));
  }
}

console.log(failed === 0 ? `\nall ${names.length} checks passed` : `\n${failed} of ${names.length} checks failed`);
process.exit(failed === 0 ? 0 : 1);
