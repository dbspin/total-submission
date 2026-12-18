// Writes THIRD-PARTY-NOTICES.md: every production dependency in package-lock.json
// with its licence and, where node_modules has it, the licence text.
// Run after `npm ci` (the Mac build does this) so platform-specific packages,
// such as sharp's macOS libvips, are present. Usage: node scripts/generate-third-party-notices.mjs [out]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] ?? join(root, "THIRD-PARTY-NOTICES.md"));
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));

const entries = Object.entries(lock.packages)
  .filter(([path, p]) => path.startsWith("node_modules/") && !p.dev && !p.devOptional)
  .map(([path, p]) => ({ path, name: path.split("node_modules/").pop(), version: p.version, license: p.license ?? "see package" }))
  .sort((a, b) => a.name.localeCompare(b.name));

const lines = [
  "# Third-party notices",
  "",
  "Total Submission itself is licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).",
  "It includes the open-source components below, each under its own licence.",
  "",
  "## Node.js",
  "",
  "The Mac app embeds the Node.js runtime. Its licence (MIT, with notices for the components it bundles) is in",
  "`Contents/Resources/node-LICENSE` inside the app. https://nodejs.org",
  "",
  "## SQLite",
  "",
  "better-sqlite3 embeds SQLite, which is in the public domain. https://sqlite.org/copyright.html",
  "",
  "## LGPL notice: libvips (via sharp)",
  "",
  "Next.js can use the `sharp` image library, which loads libvips (`@img/sharp-libvips-*`) as a separate,",
  "dynamically loaded library under the GNU Lesser General Public Licence v3.0 or later. Total Submission does",
  "not modify libvips, and you may replace it with your own build of the same version. Its source code and",
  "licence text: https://github.com/lovell/sharp-libvips and https://www.gnu.org/licenses/lgpl-3.0.html.",
  "",
  "## Packages",
  "",
  "| Package | Version | Licence |",
  "|---|---|---|",
  ...entries.map((e) => `| ${e.name} | ${e.version} | ${e.license} |`),
  "",
  "## Licence texts",
  "",
];

const seen = new Set();
for (const e of entries) {
  const dir = join(root, e.path);
  if (!existsSync(dir)) continue;
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(f));
  if (!file) continue;
  const text = readFileSync(join(dir, file), "utf8").trim();
  if (seen.has(text)) continue; // identical texts (many MIT files) are listed once
  seen.add(text);
  const users = entries.filter((x) => {
    const f = existsSync(join(root, x.path)) && readdirSync(join(root, x.path)).find((g) => /^(licen[cs]e|copying|notice)(\.|$)/i.test(g));
    return f && readFileSync(join(root, x.path, f), "utf8").trim() === text;
  }).map((x) => x.name);
  lines.push(`### ${users.join(", ")}`, "", "```", text, "```", "");
}
writeFileSync(out, lines.join("\n"));
console.log(`wrote ${out} (${entries.length} packages)`);
