import { Download, Paperclip, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { deleteFileAction, uploadFileAction } from "@/server/actions";
import type { FileRecord } from "@/server/db/schema";

const KINDS = [
  { value: "script", label: "Script" },
  { value: "treatment", label: "Treatment" },
  { value: "budget", label: "Budget" },
  { value: "letter", label: "Letter" },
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
}: {
  ownerType: "project" | "application";
  ownerId: string;
  files: FileRecord[];
  heading?: string;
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
        <input
          type="file"
          name="file"
          required
          className="min-w-0 flex-1 text-[12px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-line file:bg-surface file:px-2 file:py-1 file:text-[12px] file:text-ink-soft"
        />
        <select
          name="kind"
          defaultValue="other"
          aria-label="File kind"
          className="rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink focus:border-line-strong focus:outline-none"
        >
          {KINDS.map((kind) => (
            <option key={kind.value} value={kind.value}>
              {kind.label}
            </option>
          ))}
        </select>
        <button
          data-tip="Attach a file. Uploading one with the same name adds a new version"
          type="submit"
          className="flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
        >
          <Paperclip className="size-3.5" /> Add
        </button>
      </form>

      {files.length === 0 ? (
        <p className="mt-3 text-[12px] text-ink-faint">Nothing attached yet.</p>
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
