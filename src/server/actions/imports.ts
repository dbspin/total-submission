"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

import { fetchFilmFreewayDetails } from "../imports/filmfreeway-pages";
import { importFromDocuments, importTexts, type FileReport } from "../imports/manifests";
import { describeShareImport, importShareFile } from "../share/share";
import { FILMFREEWAY_SHEET_HEADER, documentsDir, ensureDocumentsDir, importsDir } from "../db/paths";
import { setSetting } from "../settings";

/** One line for Settings about what an import did, e.g. "12 added, 30 skipped, 3 need titles." */
function importSummary(reports: FileReport[], source: string): string {
  if (reports.length === 0) return `No lists found ${source}.`;
  const unread = reports.filter((report) => report.kind === "unknown");
  const added = reports.reduce((sum, report) => sum + report.created.length, 0);
  const skipped = reports.reduce((sum, report) => sum + report.skipped.length, 0);
  const errors = reports.filter((report) => report.kind !== "unknown").flatMap((report) => report.errors);
  const needTitles = errors.filter((e) => /without a title|only a number|no title|no film/i.test(e)).length;
  const other = errors.length - needTitles;

  const parts = [`${added} added`, `${skipped} skipped`];
  if (needTitles > 0) parts.push(`${needTitles} need${needTitles === 1 ? "s" : ""} a title`);
  if (other > 0) parts.push(`${other} not understood`);
  let summary = `${parts.join(", ")}. Anything already here is skipped.`;
  if (unread.length > 0) summary += ` Couldn't read: ${unread.map((report) => report.errors[0]).join("; ")}`;
  else if (other > 0) summary += ` e.g. ${errors.find((e) => !/without a title|only a number|no title|no film/i.test(e))}`;
  return summary;
}

export async function importFromDocumentsAction(): Promise<void> {
  ensureDocumentsDir();
  let summary: string;
  try {
    summary = importSummary(importFromDocuments(), "in the Imports folder");
  } catch (error) {
    summary = `Import failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/**
 * Imports files the person picks anywhere on their computer (JSON lists,
 * Submittable exports, FilmFreeway sheets). Nothing is copied into Imports:
 * the files are read once and left where they are.
 */
export async function importChosenFilesAction(formData: FormData): Promise<void> {
  let summary: string;
  try {
    const files = formData
      .getAll("files")
      .filter((value): value is File => typeof value === "object" && value !== null && "text" in value && value.size > 0);
    const entries = await Promise.all(files.map(async (file) => ({ file: file.name, text: await file.text() })));
    summary = entries.length === 0 ? "No file was chosen." : importSummary(importTexts(entries), "in the chosen files");
  } catch (error) {
    summary = `Import failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  // The first-run setup imports too, and wants the person back on its last step.
  const back = formData.get("return_to") === "welcome" ? "/welcome?step=import&" : "/settings?";
  redirect(`${back}import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/** One click: reads the person's public FilmFreeway profile and fills their films' blank details. */
export async function fetchFilmFreewayDetailsAction(formData: FormData): Promise<void> {
  const profile = String(formData.get("profile") ?? "").trim();
  let summary: string;
  try {
    const report = await fetchFilmFreewayDetails(profile);
    if (report.errors.length > 0 && report.created.length === 0 && report.skipped.length === 0) {
      summary = `Couldn't fetch film details: ${report.errors[0]}`;
    } else {
      setSetting("filmfreeway.profile", profile);
      const bits = [`Filled details for ${report.created.length} film${report.created.length === 1 ? "" : "s"}.`];
      const already = report.skipped.filter((line) => line.includes("already filled")).length;
      if (already) bits.push(`${already} already had details.`);
      const others = report.skipped.length - already;
      if (others) bits.push(`${others} skipped (${report.skipped.find((line) => !line.includes("already filled"))}).`);
      if (report.errors.length) bits.push(`${report.errors.length} failed, e.g. ${report.errors[0]}.`);
      summary = bits.join(" ");
    }
  } catch (error) {
    summary = `Couldn't fetch film details: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/**
 * Puts a blank FilmFreeway submissions sheet (header row only) in Imports, so
 * a filmmaker can fill it in with Numbers or Excel; never overwrites one.
 */
export async function startFilmFreewaySheetAction(): Promise<void> {
  ensureDocumentsDir();
  const file = path.join(importsDir(), "FilmFreeway submissions.csv");
  const fresh = !existsSync(file);
  if (fresh) writeFileSync(file, FILMFREEWAY_SHEET_HEADER);
  if (process.platform === "darwin") {
    const child = spawn("open", ["-R", file], { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  }
  revalidatePath("/settings");
  const summary = fresh
    ? "Added “FilmFreeway submissions.csv” to Imports. Fill in one row per festival submission, save it as .csv, then press Import lists."
    : "“FilmFreeway submissions.csv” is already in Imports; add rows to it, then press Import lists.";
  redirect(`/settings?import=${encodeURIComponent(summary)}`);
}

/** Imports a share file someone sent; the outcome comes back as `?share=`. */
export async function importShareFileAction(formData: FormData): Promise<void> {
  const file = formData.get("file");
  let summary: string;
  if (!(file instanceof File) || file.size === 0) {
    summary = "Choose a share file first.";
  } else {
    try {
      const data: unknown = JSON.parse(await file.text());
      summary = describeShareImport(importShareFile(data));
    } catch (error) {
      summary =
        error instanceof SyntaxError
          ? "That file isn't a Total Submission share file (it isn't JSON)."
          : `Import failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?share=${encodeURIComponent(summary.slice(0, 280))}#share`);
}

/** Shows the documents folder in Finder (macOS only; elsewhere does nothing). */
export async function openDocumentsFolderAction(): Promise<void> {
  ensureDocumentsDir();
  if (process.platform !== "darwin") return;
  const child = spawn("open", [documentsDir()], { stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
}
