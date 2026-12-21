"use server";

import { revalidatePath } from "next/cache";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import { setSetting } from "../settings";
import {
  backupFolder,
  checkBackupFolder,
  expandHome,
  inspectArchive,
  listBackups,
  startBackup,
  startRestore,
} from "../backup/full";

type Result = { error?: string };

/** Settings → Backup: "Back up now". Returns at once; the work runs in the background. */
export async function startBackupAction(): Promise<Result> {
  const folder = backupFolder();
  const problem = checkBackupFolder(folder);
  if (problem) return { error: problem };
  const { started } = startBackup();
  if (!started) return { error: "A backup or restore is already running." };
  return {};
}

/** Folder, weekly switch and how many to keep. Saved as you change them. */
export async function saveBackupSettingsAction(formData: FormData): Promise<Result> {
  const typed = expandHome(String(formData.get("folder") ?? ""));
  if (typed) {
    const problem = checkBackupFolder(typed);
    if (problem) return { error: problem };
  }
  setSetting("backup.folder", typed);
  setSetting("backup.auto", formData.has("auto") ? "true" : "false");
  const keep = Math.round(Number(formData.get("keep")));
  if (Number.isFinite(keep)) setSetting("backup.keep", String(Math.min(100, Math.max(1, keep))));
  revalidatePath("/settings");
  return {};
}

/**
 * Starts a restore. `archive` is the file name of one the list offered, or a
 * full path the person typed. The page asks "are you sure" before calling this.
 */
export async function startRestoreAction(archive: string): Promise<Result> {
  const wanted = String(archive ?? "").trim();
  const known = listBackups().find((file) => file.name === wanted);
  const target = known?.path ?? expandHome(wanted);
  if (!target.startsWith("/") || !existsSync(target)) return { error: "That backup file was not found." };
  try {
    await inspectArchive(target);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const { started } = startRestore(path.resolve(target));
  if (!started) return { error: "A backup or restore is already running." };
  return {};
}

/** Shows the backup folder in Finder (macOS only). */
export async function openBackupFolderAction(): Promise<void> {
  if (process.platform !== "darwin") return;
  const folder = backupFolder();
  mkdirSync(folder, { recursive: true });
  const child = spawn("open", [folder], { stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
}
