/**
 * Attach the newest copy of each written piece to its project.
 *
 *   npx tsx scripts/import-project-files.ts --dry
 *   npx tsx scripts/import-project-files.ts --dir ~/somewhere/Writing
 *   TOTAL_SUBMISSION_DATA_DIR="…/Total Submission/data" npx tsx scripts/import-project-files.ts
 *
 * Reads <documents>/Writing by default (~/Documents/Total Submission/Writing on
 * a Mac). Name prefixes to strip and file-name → project aliases are personal,
 * so they come from <documents>/Imports/file-aliases.json, not from this file:
 *   { "stripPrefixes": ["Your Name "], "aliases": { "draft name": "Project title" } }
 *
 * "Newest" is newest modification time, whatever the format: a .docx edited last
 * week beats a .pdf exported in 2022. When two files share a timestamp the
 * editable format wins (docx > doc > odt > rtf > md > txt > pdf), because that
 * is the master copy.
 *
 * Idempotent: a file whose sha256 is already attached to that project is skipped.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/server/db";
import { documentsDir, importsDir } from "../src/server/db/paths";
import { files, projects } from "../src/server/db/schema";
import { saveBytes, type FileKind } from "../src/server/projects/service";

const TEXT_EXT = [".doc", ".docx", ".pdf", ".rtf", ".txt", ".md", ".odt"];
const PREFERENCE = [".docx", ".doc", ".odt", ".rtf", ".md", ".txt", ".pdf"];

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".rtf": "application/rtf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".odt": "application/vnd.oasis.opendocument.text",
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry");
const dirFlag = args.indexOf("--dir");
const dir = path.resolve(
  dirFlag >= 0 && args[dirFlag + 1] ? args[dirFlag + 1] : path.join(documentsDir(), "Writing"),
);

if (!existsSync(dir)) {
  console.error(`No folder at ${dir}. Put your writing there, or pass --dir <folder>.`);
  process.exit(1);
}

/** Personal matching hints, kept with the person's documents. */
const hints = (() => {
  try {
    return JSON.parse(readFileSync(path.join(importsDir(), "file-aliases.json"), "utf8")) as {
      stripPrefixes?: string[];
      aliases?: Record<string, string>;
    };
  } catch {
    return {};
  }
})();

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Filename → stable key: author prefix, dates, "copy" and "(flash)" markers removed. */
function pieceKey(filename: string): string {
  let base = filename.replace(/\.[^.]+$/, "");
  for (const prefix of hints.stripPrefixes ?? []) {
    if (base.toLowerCase().startsWith(prefix.toLowerCase())) base = base.slice(prefix.length).trim();
  }
  base = base.replace(/\s*-\s*\d{1,2}[.\-]\d{1,2}[.\-]\d{2,4}\s*$/, "");
  base = base.replace(/\s*\(\s*(long|flash|flash ver|tb|short|final|draft)\s*\)\s*$/i, "");
  base = base.replace(/\s+copy(\s+\d+)?$/i, "");
  base = base.replace(/\s+-\s+no name$/i, "");
  base = base.replace(/\s+v\d+$/i, "");
  base = base.replace(/(\D)\s*(\d)$/, "$1"); // "Story2" → "Story"
  return normalize(base);
}

const ALIASES: Record<string, string> = Object.fromEntries(
  Object.entries(hints.aliases ?? {}).map(([from, to]) => [normalize(from), to]),
);

/** Edit distance, so a one- or two-letter misspelling still finds its project. */
function distance(a: string, b: string): number {
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let last = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = prev[j];
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        last + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      last = temp;
    }
  }
  return prev[b.length];
}

const SCRIPT_FORMATS = new Set([
  "feature",
  "short",
  "documentary",
  "tv_drama",
  "tv_unscripted",
  "animation",
  "tv_series",
  "web_series",
  "comedy",
  "screenplay",
  "play",
  "radio",
  "experimental",
]);

type Candidate = { file: string; ext: string; mtime: number; key: string };

const candidates: Candidate[] = [];
for (const entry of readdirSync(dir)) {
  if (entry.startsWith(".")) continue;
  const full = path.join(dir, entry);
  const info = statSync(full);
  if (!info.isFile()) continue;
  const ext = path.extname(entry).toLowerCase();
  if (!TEXT_EXT.includes(ext)) continue;
  candidates.push({ file: full, ext, mtime: info.mtimeMs, key: pieceKey(entry) });
}

const byPiece = new Map<string, Candidate[]>();
for (const candidate of candidates) {
  byPiece.set(candidate.key, [...(byPiece.get(candidate.key) ?? []), candidate]);
}

const picks = [...byPiece.entries()]
  .map(([key, list]) => {
    const sorted = [...list].sort((a, b) => {
      if (b.mtime !== a.mtime) return b.mtime - a.mtime;
      return PREFERENCE.indexOf(a.ext) - PREFERENCE.indexOf(b.ext);
    });
    return { key, chosen: sorted[0], older: sorted.slice(1) };
  })
  .sort((a, b) => a.key.localeCompare(b.key));

const projectRows = getDb()
  .select({ id: projects.id, title: projects.title, format: projects.format })
  .from(projects)
  .all();
const byTitle = new Map(projectRows.map((row) => [normalize(row.title), row]));

function resolveProject(key: string) {
  const alias = ALIASES[key];
  if (alias && byTitle.has(normalize(alias))) return byTitle.get(normalize(alias)) ?? null;
  const exact = byTitle.get(key);
  if (exact) return exact;
  for (const [title, row] of byTitle) {
    if (title.startsWith(`${key} `) || key.startsWith(`${title} `)) return row;
  }
  const compact = key.replace(/\s+/g, "");
  for (const [title, row] of byTitle) {
    if (distance(compact, title.replace(/\s+/g, "")) <= 2) return row;
  }
  return null;
}

const existing = new Set(
  getDb()
    .select({ ownerId: files.ownerId, sha256: files.sha256 })
    .from(files)
    .where(eq(files.ownerType, "project"))
    .all()
    .map((row) => `${row.ownerId}:${row.sha256}`),
);

const attached: string[] = [];
const alreadyThere: string[] = [];
const unmatched: string[] = [];
const superseded: string[] = [];
const touched = new Set<string>();
const chosenFor = new Map<string, { name: string; mtime: number }>();

for (const { key, chosen, older } of picks) {
  const project = resolveProject(key);
  const name = path.basename(chosen.file).replace(/\s+copy(\s+\d+)?(?=\.[^.]+$)/i, "");

  if (project) {
    const prior = chosenFor.get(project.id);
    if (prior && prior.mtime >= chosen.mtime) {
      superseded.push(
        `${name} superseded by ${prior.name} for ${project.title} (${new Date(prior.mtime)
          .toISOString()
          .slice(0, 10)})`,
      );
      continue;
    }
    chosenFor.set(project.id, { name, mtime: chosen.mtime });
  }

  if (!project) {
    unmatched.push(`${name} → no matching project`);
    if (older.length > 0) superseded.push(`${key}: ${older.map((f) => path.basename(f.file)).join(", ")}`);
    continue;
  }

  const buffer = readFileSync(chosen.file);
  const sha = createHash("sha256").update(buffer).digest("hex");

  if (existing.has(`${project.id}:${sha}`)) {
    alreadyThere.push(`${name} → ${project.title} (already attached)`);
    touched.add(project.id);
    continue;
  }

  if (!dryRun) {
    const kind: FileKind = SCRIPT_FORMATS.has(project.format) ? "script" : "other";
    saveBytes(
      "project",
      project.id,
      name,
      MIME[chosen.ext] ?? "application/octet-stream",
      buffer,
      kind,
    );
  }
  existing.add(`${project.id}:${sha}`);
  touched.add(project.id);
  attached.push(`${name} → ${project.title} (${new Date(chosen.mtime).toISOString().slice(0, 10)})`);

  if (older.length > 0) {
    superseded.push(`${name}: superseded ${older.map((f) => `${path.basename(f.file)} (${new Date(f.mtime).toISOString().slice(0, 10)})`).join(", ")}`);
  }
}

const withFiles = new Set([
  ...getDb()
    .select({ ownerId: files.ownerId })
    .from(files)
    .where(eq(files.ownerType, "project"))
    .all()
    .map((row) => row.ownerId),
  ...touched,
]);
const noFile = projectRows.filter((row) => !withFiles.has(row.id)).map((row) => row.title);

console.log(`${dryRun ? "[dry run] would attach" : "attached"} ${attached.length} file(s)`);
for (const line of attached) console.log(`  + ${line}`);
if (alreadyThere.length > 0) console.log(`${alreadyThere.length} already attached, skipped`);
if (unmatched.length > 0) {
  console.log(`${unmatched.length} file(s) with no matching project:`);
  for (const line of unmatched) console.log(`  = ${line}`);
}
if (superseded.length > 0) {
  console.log(`Older versions left on disk (not uploaded):`);
  for (const line of superseded) console.log(`  - ${line}`);
}
if (noFile.length > 0) {
  console.log(`${noFile.length} project(s) still have no file:`);
  console.log(`  ${noFile.join(", ")}`);
}

closeDb();
process.exit(0);

