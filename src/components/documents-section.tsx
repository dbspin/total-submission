import { FolderOpen } from "lucide-react";
import path from "node:path";

import {
  fetchFilmFreewayDetailsAction,
  importChosenFilesAction,
  importFromDocumentsAction,
  openDocumentsFolderAction,
  startFilmFreewaySheetAction,
} from "@/server/actions";
import { documentsDir, importsDir } from "@/server/db/paths";
import { getSetting } from "@/server/settings";
import { listImportFiles, type ImportKind } from "@/server/imports/manifests";

const KIND_LABELS: Record<Exclude<ImportKind, "unknown">, string> = {
  projects: "projects",
  submissions: "submissions",
  submittable: "Submittable submissions",
  filmfreeway: "FilmFreeway submissions",
  "filmfreeway-page": "FilmFreeway film page",
  share: "projects in a share file",
};

const buttonClass =
  "flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink";

/** Settings → the person's own folder of import lists, kept outside the app's code. */
export function DocumentsSection({ params }: { params: { import?: string } }) {
  const lists = listImportFiles();
  const isMac = process.platform === "darwin";

  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">Import</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            Bring in projects and past submissions from a file anywhere on your computer. Anything
            already in the app is skipped, and importing a newer file later brings statuses up to
            date. The app reads:
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11.5px] leading-relaxed text-ink-faint">
            <li>
              <span className="text-ink-soft">Submittable</span>: on submittable.com open My
              Submissions, clear any filters and press the Download icon; pick that .csv.
            </li>
            <li>
              <span className="text-ink-soft">FilmFreeway</span>: a .csv with a row per festival
              submission and Project, Festival and Status columns (Category, Date Submitted, Judging
              Status, Fee and Project Type are read too). Keep one in Numbers or Excel with{" "}
              <span className="text-ink-soft">Start a FilmFreeway sheet</span> and save it as CSV.
              FilmFreeway's own export has no synopsis, logline, genre or runtime: to bring those in,
              open a film and press Fetch film details there, or press it here with your profile address, or save a film's page (File → Save Page As) and pick the .html file.
              Only blank details are filled; what you wrote is kept.
            </li>
            <li>
              <span className="text-ink-soft">Lists</span> of projects or submissions as JSON, in
              the format the documents folder&rsquo;s README explains.
            </li>
          </ul>
        </div>
        {isMac ? (
          <form action={openDocumentsFolderAction} className="shrink-0">
            <button data-tip="Open your Imports folder in Finder" type="submit" className={buttonClass}>
              <FolderOpen className="size-3.5" /> Show in Finder
            </button>
          </form>
        ) : null}
      </div>

      {params.import ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          {params.import}
        </p>
      ) : null}

      <form action={importChosenFilesAction} className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="file"
          name="files"
          multiple
          required
          accept=".csv,.tsv,.txt,.json,.html,.htm,text/csv,application/json,text/html"
          aria-label="Files to import"
          title="Pick one or more .csv, .json or saved FilmFreeway .html files from anywhere on your computer"
          className="min-w-0 flex-1 text-[12px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2 file:py-1 file:text-[12px] file:text-ink-soft"
        />
        <button data-tip="Import the files you picked. Anything already in the app is skipped" type="submit" className={buttonClass}>
          Import chosen files
        </button>
      </form>

      <form action={fetchFilmFreewayDetailsAction} className="mt-3 flex flex-wrap items-center gap-2">
        <input spellCheck={false} autoCorrect="off" autoCapitalize="off"
          type="text"
          name="profile"
          required
          defaultValue={getSetting("filmfreeway.profile", "")}
          placeholder="filmfreeway.com/YourName"
          aria-label="Your FilmFreeway profile address"
          className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink"
        />
        <button
          data-tip="Reads your public FilmFreeway profile and each film's page, and fills blank synopsis, logline, year, runtime and genres. Your own text is kept"
          type="submit"
          className={buttonClass}
        >
          Fetch film details
        </button>
      </form>

      <h3 className="mt-5 text-[12px] font-semibold text-ink-soft">Or from your Imports folder</h3>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
        Files you leave in <span className="font-mono">Imports</span> are read each time you press
        Import lists, which suits a sheet you keep updating.
      </p>
      {lists.length === 0 ? (
        <p className="mt-2 text-[12px] text-ink-faint">No lists in the Imports folder yet.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {lists.map((list) => (
            <li key={list.file} className="flex items-center justify-between gap-3 text-[11.5px]">
              <span className="font-mono text-ink-soft">{path.basename(list.file)}</span>
              <span className={list.error ? "text-danger" : "text-ink-faint"}>
                {list.error
                  ? "can't be read"
                  : list.kind === "unknown"
                    ? "not a list"
                    : `${list.count} ${KIND_LABELS[list.kind]}`}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <form action={importFromDocumentsAction}>
          <button data-tip="Read every file in the Imports folder. Anything already in the app is skipped" type="submit" className={buttonClass} disabled={lists.length === 0}>
            Import lists
          </button>
        </form>
        <form action={startFilmFreewaySheetAction}>
          <button
            type="submit"
            className={buttonClass}
            data-tip="Adds a blank FilmFreeway submissions sheet to Imports, with the columns the app reads"
          >
            Start a FilmFreeway sheet
          </button>
        </form>
      </div>

      <p className="mt-3 break-all font-mono text-[10.5px] leading-relaxed text-ink-faint">
        {lists.length === 0 ? importsDir() : documentsDir()}
      </p>
    </section>
  );
}
