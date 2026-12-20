import { BookmarkPlus, Download, Trash2 } from "lucide-react";

import { AutoFileInput } from "@/components/auto-file-input";
import { cn } from "@/lib/utils";
import {
  attachBankFileAction,
  deleteFileAction,
  keepInBankAction,
  uploadFileAction,
} from "@/server/actions";
import type { FileRecord } from "@/server/db/schema";

const KINDS = [
  { value: "script", label: "Script" },
  { value: "treatment", label: "Treatment" },
  { value: "budget", label: "Budget" },
  { value: "letter", label: "Letter" },
  { value: "cv", label: "CV" },
  { value: "proof", label: "Proof / certificate" },
  { value: "image", label: "Image" },
  { value: "other", label: "Other" },
];

function humanSize(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Uploads and lists files for a project or an application.
 *
 * Every upload is hashed and versioned by title, so re-uploading "Treatment.pdf"
 * becomes v2 and the old bytes stay on disk.
 */
export function FilePanel({
  ownerType,
  ownerId,
  files,
  heading = "Files",
  bankFiles,
  defaultKind = "other",
  emptyText = "Nothing attached yet.",
}: {
  ownerType: "project" | "application" | "bank";
  ownerId: string;
  files: FileRecord[];
  heading?: string;
  /** On an application: the answer bank's documents, offered for re-use. */
  bankFiles?: FileRecord[];
  defaultKind?: string;
  emptyText?: string;
}) {
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif text-sm font-semibold text-ink">{heading}</h2>
        <span className="text-[11px] text-ink-faint">{files.length} file{files.length === 1 ? "" : "s"}</span>
      </div>

      <form action={uploadFileAction} className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="ownerType" value={ownerType} />
        <input type="hidden" name="ownerId" value={ownerId} />
        <select
          name="kind"
          defaultValue={defaultKind}
          aria-label="File kind"
          className="rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink focus:border-line-strong focus:outline-none"
        >
          {KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
        <AutoFileInput
          name="file"
          required
          aria-label="Add a file"
          data-tip="Choose a file to add it. One with the same name is kept as a new version"
          className="min-w-0 flex-1 text-[12px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2 file:py-1 file:text-[12px] file:text-ink-soft"
        />
      </form>

      {bankFiles && bankFiles.length > 0 ? (
        <form action={attachBankFileAction} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="applicationId" value={ownerId} />
          <select
            name="fileId"
            aria-label="Document from the answer bank"
            data-tip="A copy of the chosen document is attached here; the bank keeps its own"
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink focus:border-line-strong focus:outline-none"
          >
            {bankFiles.map((file) => (
              <option key={file.id} value={file.id}>
                {file.title}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-md border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-soft transition-colors hover:text-ink"
          >
            Add from answer bank
          </button>
        </form>
      ) : null}

      {files.length === 0 ? (
        <p className="mt-3 text-[12px] text-ink-faint">{emptyText}</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-2 rounded-md border border-line bg-surface-muted px-2.5 py-1.5"
            >
              <a
                data-tip="Download this file"
                href={`/api/files/${file.id}`}
                className="flex min-w-0 flex-1 items-center gap-2 text-[12.5px] text-ink hover:underline"
              >
                <Download className="size-3.5 shrink-0 text-ink-faint" />
                <span className="truncate">{file.title}</span>
              </a>
              <span className="shrink-0 text-[11px] text-ink-faint">
                {file.kind}
                {file.version > 1 ? ` · v${file.version}` : ""} · {humanSize(file.sizeBytes)}
              </span>
              {ownerType !== "bank" ? (
                <form action={keepInBankAction}>
                  <input type="hidden" name="fileId" value={file.id} />
                  <button
                    data-tip="Keep a copy in the answer bank to re-use on other applications"
                    type="submit"
                    aria-label={`Keep ${file.title} in the answer bank`}
                    className="grid size-6 place-items-center rounded text-ink-faint transition-colors hover:bg-surface hover:text-ink"
                  >
                    <BookmarkPlus className="size-3.5" />
                  </button>
                </form>
              ) : null}
              <form action={deleteFileAction}>
                <input type="hidden" name="id" value={file.id} />
                <input type="hidden" name="ownerType" value={ownerType} />
                <input type="hidden" name="ownerId" value={ownerId} />
                <button
                  data-tip="Delete this file"
                  type="submit"
                  aria-label={`Delete ${file.title}`}
                  className={cn(
                    "grid size-6 place-items-center rounded text-ink-faint transition-colors",
                    "hover:bg-danger-soft hover:text-danger",
                  )}
                >
                  <Trash2 className="size-3.5" />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
