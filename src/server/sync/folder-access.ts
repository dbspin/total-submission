import { accessSync, constants, mkdirSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export type FolderProblem = {
  /** Plain words for the person, no error codes up front. */
  message: string;
  /** True when macOS (not the folder itself) is the likely reason, so Settings offers the Privacy pane. */
  permission: boolean;
};

/** Folders macOS keeps private until the app is allowed in. */
function protectedArea(folder: string): string | null {
  const home = os.homedir();
  if (folder.includes("/Library/Mobile Documents/")) return "iCloud Drive";
  for (const name of ["Documents", "Desktop", "Downloads"]) {
    const root = path.join(home, name);
    if (folder === root || folder.startsWith(root + path.sep)) return `your ${name} folder`;
  }
  if (folder.startsWith("/Volumes/")) return "that drive";
  return null;
}

/** Turns a file-system error into something a person can act on. */
export function describeFolderError(error: unknown, folder: string): FolderProblem {
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? "";
  const detail = error instanceof Error ? error.message : String(error);
  const area = protectedArea(folder);
  if (code === "EACCES" || code === "EPERM") {
    return {
      permission: true,
      message: area
        ? `macOS hasn't let Total Submission into ${area} yet, so it can't use ${folder}.`
        : `This Mac won't let Total Submission use ${folder}. Check that you own the folder and can write to it.`,
    };
  }
  if (code === "ENOENT" || code === "ENOTDIR") {
    return { permission: false, message: `${folder} can't be created because part of the path isn't a folder. Choose another folder.` };
  }
  if (code === "ENOSPC") return { permission: false, message: "There's no room left on this disk to use that folder." };
  if (code === "EROFS") return { permission: false, message: `${folder} is read-only. Choose a folder you can write to.` };
  return { permission: false, message: `Can't use ${folder}: ${detail}` };
}

/** Makes the folder if needed and checks it can be listed and written. Null means it works. */
export function probeSyncFolder(folder: string): FolderProblem | null {
  try {
    mkdirSync(folder, { recursive: true });
    if (!statSync(folder).isDirectory()) {
      return { permission: false, message: `${folder} is a file, not a folder. Choose another.` };
    }
    accessSync(folder, constants.R_OK | constants.W_OK);
    readdirSync(/*turbopackIgnore: true*/ folder);
    return null;
  } catch (error) {
    return describeFolderError(error, folder);
  }
}
