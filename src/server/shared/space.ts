import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from "node:fs";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promises as fsp } from "node:fs";
import os from "node:os";
import path from "node:path";

import { getSqlite } from "../db";
import { dataRoot } from "../db/paths";
import { getSetting, setSetting } from "../settings";
import {
  SYNC_VERSION,
  columnsOf,
  deviceIdentity,
  exportFileBytes,
  importFileBytes,
  mergeSnapshot,
  requestICloudDownload,
  suggestedSyncFolder,
  writeAtomically,
  type MergeCounts,
  type Row,
  type SyncSnapshot,
} from "../sync/engine";
import { SYNCED_TABLES, type SyncedTable } from "../sync/triggers";
import { baselineLog, logEvent, logIsStarted, logResolution, recordChanges } from "./activity";

/**
 * Shared projects: two or more people work on one project, each in their own
 * copy of the app, through a folder that iCloud Drive, Dropbox or similar keeps
 * in step. There is no server, and the live database never goes in the folder.
 *
 *   <folder>/space.json              what this folder is (written once)
 *   <folder>/member-<id>.json        one file per computer, written only by it
 *   <folder>/files/<sha256>          attached files, named by content
 *
 * It is the same idea as syncing your own computers (`sync/engine.ts`), cut
 * down to one project and everything under it: its details, submissions,
 * applications and checklists (where the answers live), notes and attached
 * files. The answer bank and every other project stay private.
 *
 * Clashes are not settled by the clock. Each row remembers the edit time it had
 * at the last sync (`shared_base`). If both sides changed it since, and the
 * content differs, neither copy is touched: the clash goes on a list and
 * someone chooses. The choice is written back with a fresh edit time and
 * announced in the member file, so the other person's copy follows it instead
 * of asking the same question again.
 */

/**
 * A space's folder does not have to be one that iCloud or Dropbox keeps in step.
 * A "mailbox" is a folder the app owns (`<data>/shared/<space id>`) with the very
 * same layout. Anything that can carry the files in it to the other Mac (an
 * update file, a direct connection) is a transport; the merge, the clash
 * prompts and the Activity log run on the mailbox exactly as they do on a
 * synced folder.
 */
export function mailboxFolder(spaceId: string): string {
  return path.join(dataRoot(), "shared", spaceId);
}

/** True for a space whose folder is a mailbox the app owns. */
export function isMailbox(space: Pick<SharedSpace, "folder">): boolean {
  return space.folder.startsWith(`${path.join(dataRoot(), "shared")}${path.sep}`);
}

export const SPACE_FORMAT = "total-submission-shared-space";
export const MEMBER_FORMAT = "total-submission-shared";

type SpaceSnapshot = Omit<SyncSnapshot, "format"> & {
  format: typeof MEMBER_FORMAT;
  space: { id: string; name: string };
  /** Clashes this person has settled: the row, and the edit time written when they did. */
  resolutions: Array<{ table: SyncedTable; id: string; at: number }>;
};

export type SpaceKind = "project" | "application";

export type SharedSpace = {
  id: string;
  /** "project": a project and everything under it. "application": one application with its checklist, answers and files. */
  kind: SpaceKind;
  /** The project's or the application's id (the field keeps its first name). */
  projectId: string;
  name: string;
  folder: string;
  createdAt: number;
  lastSyncAt: number | null;
  lastMessage: string | null;
};

export type SpaceMember = { id: string; name: string; writtenAt: string; error?: string; counts?: MergeCounts };

export type SpaceConflict = {
  id: string;
  table: SyncedTable;
  kind: string;
  label: string;
  member: string;
  at: number;
  fields: Array<{ name: string; mine: string; theirs: string }>;
};

const MEMBER_FILE = /^member-([0-9a-f-]{36})\.json$/;
const MEMBER_PLACEHOLDER = /^\.(member-[0-9a-f-]{36}\.json)\.icloud$/;
const SKIP_COLUMNS = new Set(["id", "created_at", "updated_at", "storage_path"]);

const KIND: Record<SyncedTable, string> = {
  projects: "the project details",
  project_submissions: "a submission",
  applications: "an application",
  application_requirements: "a checklist item or answer",
  research_notes: "a note",
  answer_bank: "an answer",
  files: "an attached file",
};

/* ------------------------------------------------------------------ */
/* Looking up spaces                                                   */
/* ------------------------------------------------------------------ */

type SpaceRow = {
  id: string;
  kind: string;
  project_id: string;
  name: string;
  folder: string;
  created_at: number;
  last_sync_at: number | null;
  last_message: string | null;
};

function toSpace(row: SpaceRow | undefined): SharedSpace | null {
  if (!row) return null;
  return {
    id: row.id,
    kind: row.kind === "application" ? "application" : "project",
    projectId: row.project_id,
    name: row.name,
    folder: row.folder,
    createdAt: row.created_at,
    lastSyncAt: row.last_sync_at,
    lastMessage: row.last_message,
  };
}

export function spaceForProject(projectId: string): SharedSpace | null {
  return toSpace(getSqlite().prepare(`SELECT * FROM shared_spaces WHERE project_id = ?`).get(projectId) as SpaceRow | undefined);
}

/** Same lookup for an application id: ids are unique across both kinds. */
export const spaceForApplication = spaceForProject;

export function spaceById(id: string): SharedSpace | null {
  return toSpace(getSqlite().prepare(`SELECT * FROM shared_spaces WHERE id = ?`).get(id) as SpaceRow | undefined);
}

export function listSpaces(): SharedSpace[] {
  return (getSqlite().prepare(`SELECT * FROM shared_spaces ORDER BY name`).all() as SpaceRow[]).map(
    (row) => toSpace(row)!,
  );
}

export function projectIsShared(projectId: string): boolean {
  return !!getSqlite().prepare(`SELECT 1 FROM shared_spaces WHERE project_id = ?`).get(projectId);
}

/** What the last pass found, for the panel. */
export function lastSpaceResult(spaceId: string): { at: string; ok: boolean; message: string; members: SpaceMember[] } | null {
  try {
    return JSON.parse(getSetting(`shared.result.${spaceId}`, "")) as ReturnType<typeof lastSpaceResult>;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Folder addresses                                                    */
/* ------------------------------------------------------------------ */

export type JoinInput =
  | { kind: "path"; path: string }
  | { kind: "link"; url: string }
  | { kind: "bad"; reason: string };

/**
 * Accepts what people actually paste: a path (with ~, quotes or backslashed
 * spaces, as dragged from Finder), a file:// address, or a web link.
 */
export function parseJoinInput(raw: string): JoinInput {
  let text = raw.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
  if (!text) return { kind: "bad", reason: "Paste the folder's location or its link first." };

  if (/^https?:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      return { kind: "link", url: url.toString() };
    } catch {
      return { kind: "bad", reason: "That link doesn't look right." };
    }
  }
  if (/^file:\/\//i.test(text)) {
    try {
      text = decodeURIComponent(new URL(text).pathname);
    } catch {
      return { kind: "bad", reason: "That file address doesn't look right." };
    }
  }
  text = text.replace(/\\(.)/g, "$1");
  if (text.startsWith("~")) text = text.replace(/^~(?=$|\/)/, os.homedir());
  if (!text.startsWith("/")) {
    return { kind: "bad", reason: "Paste the folder's full location (starting with / or ~) or its web link." };
  }
  return { kind: "path", path: path.resolve(text) };
}

export function suggestedSharedFolder(title: string): string {
  const safe = title.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Shared project";
  return path.join(path.dirname(suggestedSyncFolder()), "Total Submission Shared", safe);
}

/**
 * Where a project is shared from when the person just clicks Share: iCloud
 * Drive if this Mac has it, else Dropbox, else nothing (they choose a folder).
 * The folder is new and named after the project; a name already taken by another
 * project's folder gets a number.
 */
export function shareProvider(): { name: "iCloud Drive" | "Dropbox"; root: string } | null {
  const icloud = path.dirname(suggestedSyncFolder());
  if (existsSync(icloud)) return { name: "iCloud Drive", root: icloud };
  const dropbox = path.join(os.homedir(), "Dropbox");
  if (existsSync(dropbox)) return { name: "Dropbox", root: dropbox };
  return null;
}

export function defaultShareFolder(title: string): string | null {
  const provider = shareProvider();
  if (!provider) return null;
  const safe = title.replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Shared project";
  const base = path.join(provider.root, "Total Submission Shared");
  for (let n = 1; n < 100; n += 1) {
    const candidate = path.join(base, n === 1 ? safe : `${safe} ${n}`);
    try {
      if (!existsSync(candidate) || readdirSync(candidate).every((entry) => entry.startsWith("."))) return candidate;
    } catch {
      // unreadable: try the next name
    }
  }
  return path.join(base, `${safe} ${Date.now()}`);
}

/** Shows a folder in Finder. Best effort; does nothing off a Mac. */
export function revealFolder(folder: string): void {
  if (process.platform !== "darwin" || !existsSync(folder)) return;
  execFile("open", [folder], () => undefined);
}

/** The message to send the other person, in plain words. */
export function invitationText(name: string, mine: string): string {
  return [
    `Hi, I've shared "${name}" with you in Total Submission${mine ? ` (from ${mine})` : ""}.`,
    ``,
    `1. Accept the folder invitation that arrives with this message (iCloud Drive or Dropbox). It appears on your Mac in a minute or two.`,
    `2. Open Total Submission and go to Projects. A banner says "${name}" is waiting; click Join.`,
    ``,
    `After that, changes go back and forth by themselves. If we both change the same thing, the app asks which to keep.`,
  ].join("\n");
}

type Found = Array<{ folder: string; name: string }>;
let inviteCache: { at: number; found: Found } | null = null;
let inviteScan: Promise<void> | null = null;

/**
 * Shared folders already on this Mac that this copy hasn't joined.
 *
 * This runs in the layout of every page, so it must never touch the disk on the
 * request path: iCloud, Dropbox and cloud-drive folders can take seconds to
 * list (a mounted drive that has gone stale can hang), and every page waited for
 * that. It answers from the last scan at once and refreshes it in the background
 * at most every 20 seconds, so a new invitation shows up on a following page.
 */
export function pendingInvites(): Found {
  if (!inviteScan && (!inviteCache || Date.now() - inviteCache.at >= 20_000)) {
    inviteScan = scanSpaceFolders()
      .then((found) => {
        inviteCache = { at: Date.now(), found };
      })
      .catch(() => {
        inviteCache = { at: Date.now(), found: inviteCache?.found ?? [] };
      })
      .finally(() => {
        inviteScan = null;
      });
  }
  const joined = new Set(listSpaces().map((space) => space.folder));
  return (inviteCache?.found ?? []).filter((item) => !joined.has(item.folder));
}

/*
 * "Not now" on a banner. Remembered per Mac (the key ends in _last, which keeps it out of sync), so a
 * dismissed invitation stays quiet but is still listed in Settings, where it can be shown again or joined.
 */
const DISMISSED_KEY = "shared.dismissed_invites_last";

function dismissedFolders(): string[] {
  try {
    const list = JSON.parse(getSetting(DISMISSED_KEY, "[]")) as unknown;
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function isDismissedInvite(folder: string): boolean {
  return dismissedFolders().includes(folder);
}

/** What the banner shows: waiting folders the person hasn't said "not now" to. */
export function bannerInvites(): Array<{ folder: string; name: string }> {
  const hidden = new Set(dismissedFolders());
  return pendingInvites().filter((item) => !hidden.has(item.folder));
}

export function dismissInvite(folder: string): void {
  const list = dismissedFolders();
  if (folder && !list.includes(folder)) setSetting(DISMISSED_KEY, JSON.stringify([...list, folder]));
}

export function restoreInvite(folder: string): void {
  setSetting(DISMISSED_KEY, JSON.stringify(dismissedFolders().filter((item) => item !== folder)));
}

function spaceFolderRoots(): string[] {
  const roots = [
    path.dirname(suggestedSyncFolder()),
    path.join(os.homedir(), "Dropbox"),
    path.join(os.homedir(), "Documents"),
  ];
  try {
    const cloud = path.join(os.homedir(), "Library/CloudStorage");
    for (const entry of readdirSync(cloud)) roots.push(path.join(cloud, entry));
  } catch {
    // no cloud storage folder
  }
  return roots;
}

/**
 * The same search as findSpaceFolders, without blocking the server: each folder
 * is read asynchronously, the roots are searched side by side, and the whole
 * scan gives up after a time budget so one unresponsive drive cannot hold it.
 */
async function scanSpaceFolders(budgetMs = 8_000): Promise<Found> {
  const joined = new Set(listSpaces().map((space) => space.id));
  const found: Found = [];
  const deadline = Date.now() + budgetMs;
  let looked = 0;
  const exists = (file: string) => fsp.access(file).then(() => true, () => false);
  const look = async (dir: string, depth: number): Promise<void> => {
    if (looked++ > 600 || Date.now() > deadline) return;
    const marker = path.join(dir, "space.json");
    try {
      const hasMarker = await exists(marker);
      if (hasMarker || (await exists(path.join(dir, ".space.json.icloud")))) {
        const info = hasMarker ? (JSON.parse(await fsp.readFile(marker, "utf8")) as { id?: string; name?: string }) : {};
        if (!info.id || !joined.has(info.id)) found.push({ folder: dir, name: info.name ?? path.basename(dir) });
        return;
      }
      if (depth >= 2) return;
      for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "Library" && entry.name !== "node_modules") {
          await look(path.join(dir, entry.name), depth + 1);
        }
      }
    } catch {
      // unreadable: skip
    }
  };
  let roots: string[] = [];
  try {
    roots = spaceFolderRoots();
  } catch {
    // none
  }
  // One slow root must not stop the others, nor the scan wait past the budget.
  await Promise.race([
    Promise.all(roots.map((root) => look(root, 0))),
    new Promise<void>((resolve) => setTimeout(resolve, budgetMs).unref?.()),
  ]);
  return found;
}

/** Folders on this Mac that already hold a shared project, so a pasted web link can be matched to its folder. */
export function findSpaceFolders(): Array<{ folder: string; name: string }> {
  const roots = spaceFolderRoots();
  const joined = new Set(listSpaces().map((space) => space.id));
  const found: Array<{ folder: string; name: string }> = [];
  let looked = 0;
  const look = (dir: string, depth: number) => {
    if (looked++ > 600) return;
    const marker = path.join(dir, "space.json");
    try {
      if (existsSync(marker) || existsSync(path.join(dir, ".space.json.icloud"))) {
        const info = existsSync(marker) ? (JSON.parse(readFileSync(marker, "utf8")) as { id?: string; name?: string }) : {};
        if (!info.id || !joined.has(info.id)) found.push({ folder: dir, name: info.name ?? path.basename(dir) });
        return;
      }
      if (depth >= 2) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "Library" && entry.name !== "node_modules") {
          look(path.join(dir, entry.name), depth + 1);
        }
      }
    } catch {
      // unreadable: skip
    }
  };
  for (const root of roots) look(root, 0);
  return found;
}

/* ------------------------------------------------------------------ */
/* Start sharing, join, stop                                           */
/* ------------------------------------------------------------------ */

export type ActionResult = { ok: boolean; message: string; projectId?: string; kind?: SpaceKind };

function shareable(projectId: string, kind: SpaceKind): { ok: true; title: string } | { ok: false; message: string } {
  const project = getSqlite()
    .prepare(`SELECT id, title FROM ${kind === "application" ? "applications" : "projects"} WHERE id = ?`)
    .get(projectId) as { id: string; title: string } | undefined;
  const noun = kind === "application" ? "application" : "project";
  if (!project) return { ok: false, message: `That ${noun} no longer exists.` };
  if (project.id.startsWith("sample-")) return { ok: false, message: `Sample ${noun}s can't be shared.` };
  if (spaceForProject(projectId)) return { ok: false, message: `This ${noun} is already shared.` };
  return { ok: true, title: project.title };
}

/**
 * Starts sharing through a mailbox the app owns, with no iCloud or Dropbox
 * folder involved. Nothing is revealed in Finder: how the files reach the
 * other person is up to the transport.
 */
export function startSharingMailbox(projectId: string, kind: SpaceKind = "project"): ActionResult {
  const check = shareable(projectId, kind);
  if (!check.ok) return check;
  const id = crypto.randomUUID();
  const folder = mailboxFolder(id);
  try {
    mkdirSync(folder, { recursive: true });
    writeAtomically(
      path.join(folder, "space.json"),
      JSON.stringify({ format: SPACE_FORMAT, version: 1, id, kind, projectId, name: check.title, createdAt: new Date().toISOString() }, null, 2),
    );
    getSqlite()
      .prepare(`INSERT INTO shared_spaces (id, kind, project_id, name, folder) VALUES (?, ?, ?, ?, ?)`)
      .run(id, kind, projectId, check.title, folder);
  } catch (error) {
    return { ok: false, message: `Couldn't start sharing: ${error instanceof Error ? error.message : String(error)}` };
  }
  const result = syncSpace(id);
  logEvent(id, "started", check.title, { member: "You", mine: true });
  return { ok: result.ok, message: result.ok ? "Sharing started." : result.message, projectId, kind };
}

export function startSharing(projectId: string, rawFolder: string, kind: SpaceKind = "project"): ActionResult {
  const sqlite = getSqlite();
  const check = shareable(projectId, kind);
  if (!check.ok) return check;
  const project = { id: projectId, title: check.title };

  let chosen = rawFolder;
  if (!chosen.trim()) {
    const auto = defaultShareFolder(project.title);
    if (!auto) return { ok: false, message: "Neither iCloud Drive nor Dropbox was found on this Mac. Choose a folder that one of them keeps in step." };
    chosen = auto;
  }
  const parsed = parseJoinInput(chosen);
  if (parsed.kind === "bad") return { ok: false, message: parsed.reason };
  if (parsed.kind === "link") return { ok: false, message: "Choose a folder on this Mac. You share it with the other person afterwards." };
  const folder = parsed.path;
  if (folder === os.homedir() || folder === "/") return { ok: false, message: "Choose a folder just for this project, not your whole home folder." };

  try {
    mkdirSync(folder, { recursive: true });
    const marker = path.join(folder, "space.json");
    let id = crypto.randomUUID();
    if (existsSync(marker)) {
      const existing = JSON.parse(readFileSync(marker, "utf8")) as { id?: string; projectId?: string };
      // Re-using a folder this project was shared through before is fine; another project's is not.
      if (existing.projectId !== projectId || !existing.id) {
        return { ok: false, message: "That folder already belongs to another shared project. Choose an empty one." };
      }
      id = existing.id;
    } else if (readdirSync(folder).some((entry) => !entry.startsWith("."))) {
      return { ok: false, message: "That folder isn't empty. Choose a new, empty folder." };
    } else {
      writeAtomically(
        marker,
        JSON.stringify({ format: SPACE_FORMAT, version: 1, id, kind, projectId, name: project.title, createdAt: new Date().toISOString() }, null, 2),
      );
    }
    sqlite
      .prepare(`INSERT INTO shared_spaces (id, kind, project_id, name, folder) VALUES (?, ?, ?, ?, ?)`)
      .run(id, kind, projectId, project.title, folder);
  } catch (error) {
    return { ok: false, message: `Couldn't set up that folder: ${error instanceof Error ? error.message : String(error)}` };
  }

  const created = spaceForProject(projectId)!;
  const result = syncSpace(created.id);
  logEvent(created.id, "started", project.title, { member: "You", mine: true });
  inviteCache = null;
  revealFolder(folder);
  return { ok: result.ok, message: result.ok ? `Sharing started. Last step: send the invitation (below).` : result.message, projectId, kind };
}

export type JoinResult = ActionResult & { link?: string; folders?: Array<{ folder: string; name: string }> };

/**
 * Joins a shared project from a pasted folder location. A web link is not a
 * folder the app can read, so it is not followed: the answer says what to do
 * with it and offers any matching folders already on this Mac.
 */
export function joinSpace(raw: string): JoinResult {
  const parsed = parseJoinInput(raw);
  if (parsed.kind === "bad") return { ok: false, message: parsed.reason };

  if (parsed.kind === "link") {
    const folders = findSpaceFolders();
    return {
      ok: false,
      link: parsed.url,
      folders,
      message:
        folders.length > 0
          ? "That's a web link, which the app can't read directly. These shared folders are already on this Mac. Pick yours to join."
          : "That's a web link, which the app can't read directly. Open it, accept the shared folder (iCloud Drive or Dropbox will add it to your Mac), wait for it to appear in Finder, then paste its location here or choose it from the list.",
    };
  }

  const folder = parsed.path;
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    return { ok: false, message: "That folder isn't on this Mac yet. If you just accepted the share, give it a minute to arrive." };
  }
  const marker = path.join(folder, "space.json");
  if (!existsSync(marker)) {
    if (existsSync(path.join(folder, ".space.json.icloud"))) {
      requestICloudDownload(marker);
      return { ok: false, message: "The folder is still downloading. Try again in a minute." };
    }
    return { ok: false, message: "That folder isn't a shared project (no space.json in it). Is it the one that was shared with you?" };
  }

  let info: { id?: string; kind?: string; projectId?: string; name?: string; format?: string };
  try {
    info = JSON.parse(readFileSync(marker, "utf8"));
  } catch {
    return { ok: false, message: "That folder's space.json can't be read." };
  }
  if (info.format !== SPACE_FORMAT || !info.id || !info.projectId) {
    return { ok: false, message: "That folder isn't a shared project from this app." };
  }
  return adoptSpace(folder, { id: info.id, kind: info.kind, projectId: info.projectId, name: info.name });
}

/**
 * Joins the space whose files are already in `folder` (a synced folder, or a
 * mailbox the files were just unpacked into). Used by joining from a folder and
 * by taking in an update from someone who shares a project this Mac doesn't have yet.
 */
export function adoptSpace(
  folder: string,
  info: { id: string; kind?: string; projectId: string; name?: string },
): JoinResult {
  if (spaceById(info.id)) return { ok: false, message: "You've already joined this one.", projectId: info.projectId };
  if (spaceForProject(info.projectId)) return { ok: false, message: "This is already shared from this Mac." };
  const kind: SpaceKind = info.kind === "application" ? "application" : "project";

  const sqlite = getSqlite();
  sqlite
    .prepare(`INSERT INTO shared_spaces (id, kind, project_id, name, folder) VALUES (?, ?, ?, ?, ?)`)
    .run(info.id, kind, info.projectId, info.name ?? path.basename(folder), folder);
  const result = syncSpace(info.id);

  const arrived = sqlite
    .prepare(`SELECT 1 FROM ${kind === "application" ? "applications" : "projects"} WHERE id = ?`)
    .get(info.projectId);
  if (!arrived) {
    sqlite.prepare(`DELETE FROM shared_spaces WHERE id = ?`).run(info.id);
    return {
      ok: false,
      message: result.ok
        ? "The folder has nothing in it yet. The other person's app writes it on its next sync; try again in a few minutes."
        : result.message,
    };
  }
  inviteCache = null;
  logEvent(info.id, "joined", info.name ?? path.basename(folder), { member: "You", mine: true });
  return { ok: true, message: `Joined "${info.name ?? "the project"}".`, projectId: info.projectId, kind };
}

/** Stops sharing from this Mac. The project and everything in it stay; the folder is not touched. */
export function stopSharing(projectId: string): void {
  const space = spaceForProject(projectId);
  if (!space) return;
  const sqlite = getSqlite();
  sqlite.transaction(() => {
    sqlite.prepare(`DELETE FROM shared_conflicts WHERE space_id = ?`).run(space.id);
    sqlite.prepare(`DELETE FROM shared_base WHERE space_id = ?`).run(space.id);
    sqlite.prepare(`DELETE FROM shared_logged WHERE space_id = ?`).run(space.id);
    sqlite.prepare(`DELETE FROM shared_spaces WHERE id = ?`).run(space.id);
  })();
  setSetting(`shared.result.${space.id}`, "");
  setSetting(`shared.peer_secret.${space.id}`, "");
  setSetting(`shared.invite_secret.${space.id}`, "");
  setSetting(`shared.logged.${space.id}`, "");
}

/* ------------------------------------------------------------------ */
/* What is in scope                                                    */
/* ------------------------------------------------------------------ */

const NOT_SAMPLE_APP = `COALESCE(opportunity_id, job_id, '') NOT LIKE 'sample-%'`;

/** Everything that belongs to the project: the rows that travel. */
export function scopeRows(kind: SpaceKind, projectId: string): Record<SyncedTable, Row[]> {
  const sqlite = getSqlite();
  if (kind === "application") {
    const one = (sql: string) => sqlite.prepare(sql).all(projectId) as Row[];
    return {
      projects: [],
      project_submissions: [],
      applications: one(`SELECT * FROM applications WHERE id = ? AND id NOT LIKE 'sample-%' AND ${NOT_SAMPLE_APP}`),
      application_requirements: one(
        `SELECT * FROM application_requirements WHERE application_id IN (SELECT id FROM applications WHERE id = ? AND ${NOT_SAMPLE_APP}) ORDER BY id`,
      ),
      research_notes: [],
      answer_bank: [],
      files: one(`SELECT * FROM files WHERE owner_type = 'application' AND owner_id = ? ORDER BY id`),
    };
  }
  const all = (sql: string, ...args: unknown[]) => sqlite.prepare(sql).all(...args) as Row[];
  const apps = `SELECT id FROM applications WHERE project_id = ? AND ${NOT_SAMPLE_APP}`;
  return {
    projects: all(`SELECT * FROM projects WHERE id = ? AND id NOT LIKE 'sample-%'`, projectId),
    project_submissions: all(`SELECT * FROM project_submissions WHERE project_id = ? ORDER BY id`, projectId),
    applications: all(`SELECT * FROM applications WHERE project_id = ? AND ${NOT_SAMPLE_APP} ORDER BY id`, projectId),
    application_requirements: all(
      `SELECT * FROM application_requirements WHERE application_id IN (${apps}) ORDER BY id`,
      projectId,
    ),
    research_notes: all(`SELECT * FROM research_notes WHERE project_id = ? ORDER BY id`, projectId),
    answer_bank: [],
    files: all(
      `SELECT * FROM files WHERE (owner_type = 'project' AND owner_id = ?)
         OR (owner_type = 'application' AND owner_id IN (${apps}))
         OR (owner_type = 'note' AND owner_id IN (SELECT id FROM research_notes WHERE project_id = ?))
       ORDER BY id`,
      projectId,
      projectId,
      projectId,
    ),
  };
}

function buildSpaceSnapshot(space: SharedSpace): SpaceSnapshot {
  const sqlite = getSqlite();
  const tables = scopeRows(space.kind, space.projectId);

  // The funding calls and adverts the shared applications and notes point at.
  const pointedAt = (column: "opportunity_id" | "job_id") =>
    [...tables.applications, ...tables.research_notes]
      .map((row) => row[column])
      .filter((value): value is string => typeof value === "string" && !value.startsWith("sample-"));
  const fetchByIds = (table: "opportunities" | "jobs", ids: string[]) =>
    ids.length === 0
      ? []
      : (sqlite
          .prepare(`SELECT * FROM ${table} WHERE id IN (${ids.map(() => "?").join(",")}) ORDER BY id`)
          .all(...ids) as Row[]);
  const opportunities = fetchByIds("opportunities", pointedAt("opportunity_id"));
  const jobs = fetchByIds("jobs", pointedAt("job_id"));

  const tombstones = (
    sqlite
      .prepare(
        `SELECT t.table_name, t.row_id, t.deleted_at FROM sync_tombstones t
           JOIN shared_base b ON b.table_name = t.table_name AND b.row_id = t.row_id AND b.space_id = ?
          ORDER BY t.table_name, t.row_id`,
      )
      .all(space.id) as Array<{ table_name: string; row_id: string; deleted_at: number }>
  ).map((row) => ({ table: row.table_name as SyncedTable, id: row.row_id, deletedAt: row.deleted_at }));

  const resolutions = (
    sqlite
      .prepare(
        `SELECT table_name, row_id, resolved_at FROM shared_conflicts
          WHERE space_id = ? AND resolved_at IS NOT NULL ORDER BY resolved_at DESC LIMIT 200`,
      )
      .all(space.id) as Array<{ table_name: string; row_id: string; resolved_at: number }>
  ).map((row) => ({ table: row.table_name as SyncedTable, id: row.row_id, at: row.resolved_at }));

  return {
    format: MEMBER_FORMAT,
    version: SYNC_VERSION,
    device: deviceIdentity(),
    writtenAt: new Date().toISOString(),
    tables,
    subjects: { opportunities, jobs },
    tombstones,
    space: { id: space.id, name: space.name },
    resolutions,
  };
}

function snapshotHash(snapshot: SpaceSnapshot): string {
  const { tables, subjects, tombstones, resolutions, device } = snapshot;
  return createHash("sha256")
    .update(JSON.stringify({ tables, subjects, tombstones, resolutions, name: device.name }))
    .digest("hex");
}

/* ------------------------------------------------------------------ */
/* Clash detection                                                     */
/* ------------------------------------------------------------------ */

function labelFor(table: SyncedTable, row: Row): string {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };
  return pick("title", "label", "outlet", "key") || KIND[table];
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(empty)";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

function differingKeys(table: SyncedTable, local: Row, remote: Row): string[] {
  const columns = columnsOf(table);
  const keys: string[] = [];
  for (const key of Object.keys(remote)) {
    if (!columns.has(key) || SKIP_COLUMNS.has(key)) continue;
    const a = local[key] ?? null;
    const b = remote[key] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) keys.push(key);
  }
  return keys;
}

function recordConflict(space: SharedSpace, member: string, table: SyncedTable, local: Row, remote: Row): void {
  getSqlite()
    .prepare(
      `INSERT INTO shared_conflicts (id, space_id, table_name, row_id, label, local_json, remote_json, remote_member, remote_updated_at)
       VALUES (@id, @space, @table, @row, @label, @local, @remote, @member, @at)
       ON CONFLICT(space_id, table_name, row_id) DO UPDATE SET
         label = excluded.label, local_json = excluded.local_json, remote_json = excluded.remote_json,
         remote_member = excluded.remote_member, remote_updated_at = excluded.remote_updated_at,
         created_at = CASE WHEN shared_conflicts.resolved_at IS NULL THEN shared_conflicts.created_at ELSE CAST(unixepoch('subsec') * 1000 AS INTEGER) END,
         resolved_at = NULL, choice = NULL`,
    )
    .run({
      id: crypto.randomUUID(),
      space: space.id,
      table,
      row: String(local.id),
      label: labelFor(table, local),
      local: JSON.stringify(local),
      remote: JSON.stringify(remote),
      member,
      at: Number(remote.updated_at ?? 0),
    });
}

function dropOpenConflict(spaceId: string, table: string, rowId: string): void {
  getSqlite()
    .prepare(`DELETE FROM shared_conflicts WHERE space_id = ? AND table_name = ? AND row_id = ? AND resolved_at IS NULL`)
    .run(spaceId, table, rowId);
}

function makeHoldBack(space: SharedSpace, member: SpaceSnapshot) {
  const sqlite = getSqlite();
  const baseGet = sqlite.prepare(`SELECT updated_at FROM shared_base WHERE space_id = ? AND table_name = ? AND row_id = ?`);
  const settled = new Map(member.resolutions.map((r) => [`${r.table}:${r.id}`, r.at]));
  return (table: SyncedTable, local: Row, remote: Row): boolean => {
    const id = String(local.id);
    const base = (baseGet.get(space.id, table, id) as { updated_at: number } | undefined)?.updated_at ?? 0;
    const localAt = Number(local.updated_at ?? 0);
    const remoteAt = Number(remote.updated_at ?? 0);
    // Only one side moved since the last sync: nothing to ask.
    if (localAt <= base || remoteAt <= base) return false;
    if (differingKeys(table, local, remote).length === 0) {
      dropOpenConflict(space.id, table, id);
      return false;
    }
    // The other person already chose, after my last edit: follow their choice.
    const at = settled.get(`${table}:${id}`);
    if (at !== undefined && at >= localAt) {
      dropOpenConflict(space.id, table, id);
      return false;
    }
    recordConflict(space, member.device.name, table, local, remote);
    return true;
  };
}

/**
 * After merging one person's file: every row that now reads the same on both
 * sides is "seen". Its edit time becomes the base the next clash check measures
 * from. A row that differs (this side's own newer edit, or a clash) keeps its
 * old base, so the edit still counts as unsent.
 */
function markSeen(space: SharedSpace, member: SpaceSnapshot): void {
  const sqlite = getSqlite();
  const put = sqlite.prepare(
    `INSERT INTO shared_base (space_id, table_name, row_id, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(space_id, table_name, row_id) DO UPDATE SET updated_at = excluded.updated_at`,
  );
  sqlite.transaction(() => {
    for (const table of SYNCED_TABLES) {
      for (const remote of member.tables?.[table] ?? []) {
        const local = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(String(remote.id)) as Row | undefined;
        if (!local || differingKeys(table, local, remote).length > 0) continue;
        put.run(space.id, table, String(local.id), Number(local.updated_at ?? 0));
        dropOpenConflict(space.id, table, String(local.id));
      }
    }
  })();
}

/** Rows this computer has published get a base of 0 (unseen), so a deletion of them can still be passed on. */
function noteOwnRows(space: SharedSpace): void {
  const sqlite = getSqlite();
  const put = sqlite.prepare(`INSERT OR IGNORE INTO shared_base (space_id, table_name, row_id, updated_at) VALUES (?, ?, ?, 0)`);
  const rows = scopeRows(space.kind, space.projectId);
  sqlite.transaction(() => {
    for (const table of SYNCED_TABLES) for (const row of rows[table]) put.run(space.id, table, String(row.id));
  })();
}

/* ------------------------------------------------------------------ */
/* One pass                                                            */
/* ------------------------------------------------------------------ */

export type SpaceSyncResult = { ok: boolean; message: string; members: SpaceMember[] };

export function syncSpace(spaceId: string): SpaceSyncResult {
  const space = spaceById(spaceId);
  if (!space) return { ok: false, message: "Not shared.", members: [] };
  const finish = (result: SpaceSyncResult): SpaceSyncResult => {
    const at = new Date();
    getSqlite()
      .prepare(`UPDATE shared_spaces SET last_sync_at = ?, last_message = ? WHERE id = ?`)
      .run(at.getTime(), result.message, space.id);
    setSetting(`shared.result.${space.id}`, JSON.stringify({ at: at.toISOString(), ...result }));
    return result;
  };

  if (!existsSync(space.folder)) {
    return finish({ ok: false, message: "The shared folder can't be found. Is iCloud or Dropbox signed in and finished syncing?", members: [] });
  }

  const me = deviceIdentity();
  const members: SpaceMember[] = [];
  let waiting = 0;
  let held = 0;
  const logging = logIsStarted(space.id);

  try {
    // Edits made here since the last sync, before anyone else's are merged in.
    if (logging) recordChanges(space.id, scopeRows(space.kind, space.projectId), { member: "You", mine: true });

    for (const entry of readdirSync(/*turbopackIgnore: true*/ space.folder)) {
      const placeholder = MEMBER_PLACEHOLDER.exec(entry);
      if (placeholder) {
        requestICloudDownload(path.join(/*turbopackIgnore: true*/ space.folder, placeholder[1]));
        waiting += 1;
        continue;
      }
      const match = MEMBER_FILE.exec(entry);
      if (!match || match[1] === me.id) continue;
      const file = path.join(/*turbopackIgnore: true*/ space.folder, entry);
      try {
        const member = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as SpaceSnapshot;
        if (member.format !== MEMBER_FORMAT || member.space?.id !== space.id) throw new Error("not from this shared project");
        if (member.version > SYNC_VERSION) throw new Error("written by a newer version of the app, so update this one");
        // Only deletions of rows this project already knows about may be applied.
        const known = new Set(
          (
            getSqlite()
              .prepare(`SELECT table_name, row_id FROM shared_base WHERE space_id = ?`)
              .all(space.id) as Array<{ table_name: string; row_id: string }>
          ).map((row) => `${row.table_name}:${row.row_id}`),
        );
        const snapshot = {
          ...member,
          format: "total-submission-sync" as const,
          tombstones: (member.tombstones ?? []).filter((tomb) => known.has(`${tomb.table}:${tomb.id}`)),
          focusLog: [],
          settings: [],
        } as unknown as SyncSnapshot;
        const counts = mergeSnapshot(snapshot, {
          holdBack: makeHoldBack(space, { ...member, resolutions: member.resolutions ?? [] }),
          matchByNaturalKey: false,
        });
        markSeen(space, member);
        if (logging) {
          recordChanges(space.id, scopeRows(space.kind, space.projectId), { member: member.device.name, mine: false });
        }
        members.push({ id: member.device.id, name: member.device.name, writtenAt: member.writtenAt, counts });
      } catch (error) {
        members.push({
          id: match[1],
          name: "unknown",
          writtenAt: statSync(/*turbopackIgnore: true*/ file).mtime.toISOString(),
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Attached files: take in what the others left, leave this project's for them.
    try {
      importFileBytes(space.folder);
      const shas = new Set(
        scopeRows(space.kind, space.projectId)
          .files.map((row) => row.sha256)
          .filter((sha): sha is string => typeof sha === "string"),
      );
      exportFileBytes(space.folder, shas);
    } catch {
      // bytes arrive on a later pass
    }

    noteOwnRows(space);
    if (!logging) baselineLog(space.id, scopeRows(space.kind, space.projectId));
    held = (
      getSqlite()
        .prepare(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE space_id = ? AND resolved_at IS NULL`)
        .get(space.id) as { n: number }
    ).n;

    const snapshot = buildSpaceSnapshot(space);
    const hash = snapshotHash(snapshot);
    const own = path.join(space.folder, `member-${me.id}.json`);
    if (hash !== getSetting(`shared.hash.${space.id}`, "") || !existsSync(own)) {
      writeAtomically(own, JSON.stringify(snapshot));
      setSetting(`shared.hash.${space.id}`, hash);
    }
  } catch (error) {
    return finish({
      ok: false,
      message: `Couldn't sync: ${error instanceof Error ? error.message : String(error)}`,
      members,
    });
  }

  const totals = members.reduce(
    (sum, member) => ({
      added: sum.added + (member.counts?.added ?? 0),
      updated: sum.updated + (member.counts?.updated ?? 0),
      deleted: sum.deleted + (member.counts?.deleted ?? 0),
    }),
    { added: 0, updated: 0, deleted: 0 },
  );
  const failed = members.filter((member) => member.error);
  const message = [
    members.length === 0 ? "nobody else has joined yet" : `${members.length} other ${members.length === 1 ? "person" : "people"}`,
    totals.added + totals.updated + totals.deleted === 0
      ? "nothing new"
      : `${totals.added} added, ${totals.updated} updated, ${totals.deleted} deleted`,
    held ? `${held} ${held === 1 ? "clash needs" : "clashes need"} your decision` : "",
    waiting ? `${waiting} waiting for the folder to download` : "",
    failed.length ? `${failed.length} unreadable` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return finish({ ok: failed.length === 0, message, members });
}

/** Every shared project, one after another. Used by the five-minute job. */
export function syncAllSpaces(): { ok: boolean; message: string } {
  const spaces = listSpaces();
  if (spaces.length === 0) return { ok: true, message: "no shared projects" };
  const results = spaces.map((space) => ({ space, result: syncSpace(space.id) }));
  const bad = results.filter((entry) => !entry.result.ok);
  return {
    ok: bad.length === 0,
    message: bad.length
      ? bad.map((entry) => `${entry.space.name}: ${entry.result.message}`).join("; ")
      : `${spaces.length} shared ${spaces.length === 1 ? "project" : "projects"} in step`,
  };
}

/* ------------------------------------------------------------------ */
/* Deciding a clash                                                    */
/* ------------------------------------------------------------------ */

export function openConflicts(spaceId: string): SpaceConflict[] {
  const rows = getSqlite()
    .prepare(`SELECT * FROM shared_conflicts WHERE space_id = ? AND resolved_at IS NULL ORDER BY created_at`)
    .all(spaceId) as Array<{
    id: string;
    table_name: SyncedTable;
    label: string;
    local_json: string;
    remote_json: string;
    remote_member: string;
    remote_updated_at: number;
  }>;
  return rows.map((row) => {
    const local = JSON.parse(row.local_json) as Row;
    const remote = JSON.parse(row.remote_json) as Row;
    return {
      id: row.id,
      table: row.table_name,
      kind: KIND[row.table_name],
      label: row.label,
      member: row.remote_member,
      at: row.remote_updated_at,
      fields: differingKeys(row.table_name, local, remote).map((name) => ({
        name,
        mine: show(local[name]),
        theirs: show(remote[name]),
      })),
    };
  });
}

export function openConflictCount(spaceId: string): number {
  return (
    getSqlite()
      .prepare(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE space_id = ? AND resolved_at IS NULL`)
      .get(spaceId) as { n: number }
  ).n;
}

/**
 * Settles a clash. Whichever copy is chosen is written with a fresh edit time
 * and the choice is announced in this computer's file, so the other person's
 * copy follows instead of asking again.
 */
export function resolveConflict(conflictId: string, choice: "mine" | "theirs"): ActionResult {
  const sqlite = getSqlite();
  const row = sqlite.prepare(`SELECT * FROM shared_conflicts WHERE id = ? AND resolved_at IS NULL`).get(conflictId) as
    | { id: string; space_id: string; table_name: SyncedTable; row_id: string; remote_json: string; remote_updated_at: number }
    | undefined;
  if (!row) return { ok: false, message: "That one was already settled." };
  const space = spaceById(row.space_id);
  if (!space) return { ok: false, message: "This project isn't shared any more." };
  const table = row.table_name;
  if (!(SYNCED_TABLES as readonly string[]).includes(table)) return { ok: false, message: "Unknown item." };

  const local = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(row.row_id) as Row | undefined;
  const remoteRow = JSON.parse(row.remote_json) as Row;
  const fieldsAtStake = local ? differingKeys(table, local, remoteRow) : [];
  const at = Math.max(Date.now(), Number(local?.updated_at ?? 0) + 1, row.remote_updated_at + 1);

  sqlite.transaction(() => {
    if (local && choice === "theirs") {
      const remote = JSON.parse(row.remote_json) as Row;
      const columns = columnsOf(table);
      const set: Row = {};
      for (const [key, value] of Object.entries(remote)) {
        if (!columns.has(key) || SKIP_COLUMNS.has(key)) continue;
        // A link to a file that hasn't arrived here would break the row.
        if (key === "file_id" && value && !sqlite.prepare(`SELECT 1 FROM files WHERE id = ?`).get(String(value))) continue;
        set[key] = value;
      }
      const keys = Object.keys(set);
      if (keys.length) {
        sqlite
          .prepare(`UPDATE ${table} SET ${keys.map((k) => `"${k}" = @${k}`).join(", ")} WHERE id = @__id`)
          .run({ ...set, __id: row.row_id });
      }
    }
    if (local) sqlite.prepare(`UPDATE ${table} SET updated_at = ? WHERE id = ?`).run(at, row.row_id);
    sqlite.prepare(`UPDATE shared_conflicts SET resolved_at = ?, choice = ? WHERE id = ?`).run(at, choice, row.id);
    sqlite
      .prepare(
        `INSERT INTO shared_base (space_id, table_name, row_id, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(space_id, table_name, row_id) DO UPDATE SET updated_at = excluded.updated_at`,
      )
      .run(space.id, table, row.row_id, at);
  })();

  if (local) {
    const after = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(row.row_id) as Row | undefined;
    const who = (sqlite.prepare(`SELECT remote_member FROM shared_conflicts WHERE id = ?`).get(row.id) as { remote_member: string }).remote_member;
    logResolution(space.id, table, row.row_id, fieldsAtStake, choice === "mine" ? remoteRow : local, choice === "mine" ? local : remoteRow, choice, who, after);
  }
  syncSpace(space.id);
  return { ok: true, message: choice === "mine" ? "Kept your version." : "Used their version.", projectId: space.projectId };
}
