import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import { writeAtomically, deviceIdentity } from "../sync/engine";
import {
  MEMBER_FORMAT,
  SPACE_FORMAT,
  adoptSpace,
  lastSpaceResult,
  mailboxFolder,
  scopeRows,
  spaceById,
  spaceForProject,
  syncSpace,
  type ActionResult,
} from "./space";

/**
 * The update file: one person's side of a shared project or application as a
 * single small file, to send by Messages, Mail or AirDrop when the two apps are
 * not online together. It holds exactly what the person's computer would have
 * written into a shared folder (`space.json`, their `member-<id>.json`, the
 * attached files), so taking one in is the same merge, with the same clash
 * questions, as syncing a folder. Gzipped JSON, extension `.tsshare`.
 */

export const UPDATE_FORMAT = "total-submission-update";
export const UPDATE_EXTENSION = "tsshare";
/** Attached files are left out past this much in total, and the file says so. */
export const MAX_UPDATE_FILES_BYTES = 40 * 1024 * 1024;
const MAX_UPDATE_BYTES = 80 * 1024 * 1024;
const MAX_INFLATED_BYTES = 200 * 1024 * 1024;
const SHA = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f-]{36}$/;

type UpdateBundle = {
  format: typeof UPDATE_FORMAT;
  version: 1;
  space: { id: string; kind: "project" | "application"; projectId: string; name: string };
  from: { id: string; name: string };
  member: Record<string, unknown>;
  files: Record<string, string>;
};

export type BuiltUpdate =
  | { ok: true; bytes: Buffer; fileName: string; skippedFiles: number; fileCount: number }
  | { ok: false; message: string };

export function updateFileName(name: string): string {
  const base = name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, " ").slice(0, 60) || "Update";
  return `${base} (update).${UPDATE_EXTENSION}`;
}

/** This Mac's side of one space, made current first, as an update file. */
export function buildUpdate(spaceId: string): BuiltUpdate {
  const space = spaceById(spaceId);
  if (!space) return { ok: false, message: "That isn't shared." };
  const result = syncSpace(space.id);
  if (!result.ok && /Couldn't sync/.test(result.message)) return { ok: false, message: result.message };

  const me = deviceIdentity();
  const own = path.join(space.folder, `member-${me.id}.json`);
  if (!existsSync(own)) return { ok: false, message: "Nothing to send yet. Try again in a moment." };
  const member = JSON.parse(readFileSync(own, "utf8")) as Record<string, unknown>;

  const files: Record<string, string> = {};
  let used = 0;
  let skipped = 0;
  const wanted = new Map<string, string>();
  for (const row of scopeRows(space.kind, space.projectId).files) {
    if (typeof row.sha256 === "string" && SHA.test(row.sha256) && typeof row.storage_path === "string") {
      wanted.set(row.sha256, row.storage_path);
    }
  }
  for (const [sha, storage] of wanted) {
    try {
      if (!existsSync(storage)) continue;
      const size = statSync(storage).size;
      if (used + size > MAX_UPDATE_FILES_BYTES) {
        skipped += 1;
        continue;
      }
      const bytes = readFileSync(storage);
      if (createHash("sha256").update(bytes).digest("hex") !== sha) continue;
      files[sha] = bytes.toString("base64");
      used += size;
    } catch {
      skipped += 1;
    }
  }

  const bundle: UpdateBundle = {
    format: UPDATE_FORMAT,
    version: 1,
    space: { id: space.id, kind: space.kind, projectId: space.projectId, name: space.name },
    from: { id: me.id, name: me.name },
    member,
    files,
  };
  return {
    ok: true,
    bytes: gzipSync(Buffer.from(JSON.stringify(bundle))),
    fileName: updateFileName(space.name),
    skippedFiles: skipped,
    fileCount: Object.keys(files).length,
  };
}

/** The space an update file belongs to, without taking it in; null if it isn't one. */
export function updateSpaceId(bytes: Buffer): string | null {
  const parsed = parseUpdate(bytes);
  return typeof parsed === "string" ? null : parsed.space.id;
}

export type AcceptResult = ActionResult & { href?: string; joined?: boolean; spaceId?: string };

function parseUpdate(bytes: Buffer): UpdateBundle | string {
  if (bytes.length === 0) return "That file is empty.";
  if (bytes.length > MAX_UPDATE_BYTES) return "That file is too large to be an update from this app.";
  let data: unknown;
  try {
    data = JSON.parse(gunzipSync(bytes, { maxOutputLength: MAX_INFLATED_BYTES }).toString("utf8"));
  } catch {
    return "That isn't an update file from Total Submission.";
  }
  const bundle = data as Partial<UpdateBundle> | null;
  if (!bundle || bundle.format !== UPDATE_FORMAT) return "That isn't an update file from Total Submission.";
  if (bundle.version !== 1) return "That update was made by a newer version of the app. Update this one first.";
  const { space, from, member, files } = bundle;
  if (!space?.id || !UUID.test(space.id) || !space.projectId || typeof space.name !== "string") return "That update file is damaged.";
  if (!from?.id || !UUID.test(from.id)) return "That update file is damaged.";
  if (!member || (member as { format?: string }).format !== MEMBER_FORMAT) return "That update file is damaged.";
  if ((member as { space?: { id?: string } }).space?.id !== space.id) return "That update file is damaged.";
  if (!files || typeof files !== "object") return "That update file is damaged.";
  return bundle as UpdateBundle;
}

/**
 * Takes in an update file. If this Mac already has the shared space, the other
 * person's side is merged (clashes are asked about, as ever). If it doesn't, the
 * project or application is joined from the update.
 */
export function acceptUpdate(bytes: Buffer): AcceptResult {
  const parsed = parseUpdate(bytes);
  if (typeof parsed === "string") return { ok: false, message: parsed };
  const result = acceptBundle(parsed);
  return result.ok ? { ...result, spaceId: parsed.space.id } : result;
}

function acceptBundle(bundle: UpdateBundle): AcceptResult {
  const me = deviceIdentity();
  if (bundle.from.id === me.id) return { ok: false, message: "That update was made on this Mac." };

  const known = spaceById(bundle.space.id);
  if (!known && spaceForProject(bundle.space.projectId)) {
    return { ok: false, message: "This Mac already shares that one in another way. Stop sharing it first, then open the update." };
  }
  const folder = known?.folder ?? mailboxFolder(bundle.space.id);
  const fresh = !known && !existsSync(folder);
  const href = `/${bundle.space.kind === "application" ? "apply" : "projects"}/${bundle.space.projectId}#shared`;

  try {
    mkdirSync(folder, { recursive: true });
    if (!existsSync(path.join(folder, "space.json"))) {
      writeAtomically(
        path.join(folder, "space.json"),
        JSON.stringify(
          { format: SPACE_FORMAT, version: 1, id: bundle.space.id, kind: bundle.space.kind, projectId: bundle.space.projectId, name: bundle.space.name },
          null,
          2,
        ),
      );
    }
    const target = path.join(folder, `member-${bundle.from.id}.json`);
    const incomingAt = String((bundle.member as { writtenAt?: string }).writtenAt ?? "");
    if (existsSync(target)) {
      const current = JSON.parse(readFileSync(target, "utf8")) as { writtenAt?: string };
      if (current.writtenAt && incomingAt && current.writtenAt >= incomingAt) {
        return { ok: true, message: `You already have this update from ${bundle.from.name} (or a newer one). Nothing to do.`, href, projectId: bundle.space.projectId, kind: bundle.space.kind };
      }
    }
    for (const [sha, base64] of Object.entries(bundle.files)) {
      if (!SHA.test(sha) || typeof base64 !== "string") continue;
      const blob = path.join(folder, "files", sha);
      if (existsSync(blob)) continue;
      const data = Buffer.from(base64, "base64");
      if (createHash("sha256").update(data).digest("hex") !== sha) continue;
      mkdirSync(path.dirname(blob), { recursive: true });
      writeAtomically(blob, data);
    }
    writeAtomically(target, JSON.stringify(bundle.member));
  } catch (error) {
    if (fresh) rmSync(folder, { recursive: true, force: true });
    return { ok: false, message: `Couldn't take in that update: ${error instanceof Error ? error.message : String(error)}` };
  }

  if (known) {
    const result = syncSpace(known.id);
    const last = lastSpaceResult(known.id);
    return {
      ok: result.ok,
      message: `Took in ${bundle.from.name}'s update to “${known.name}”: ${(last?.message ?? result.message).replace(/^\d+ other (person|people) · /, "")}.`,
      href,
      projectId: known.projectId,
      kind: known.kind,
    };
  }

  const joined = adoptSpace(folder, { id: bundle.space.id, kind: bundle.space.kind, projectId: bundle.space.projectId, name: bundle.space.name });
  if (!joined.ok) {
    if (fresh) rmSync(folder, { recursive: true, force: true });
    return joined;
  }
  return { ...joined, href, joined: true, message: `Joined “${bundle.space.name}” from ${bundle.from.name}'s update.` };
}
