"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export type DeleteImpact = {
  submissions: number;
  files: number;
  links: number;
  applications: number;
  notes: number;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A delete button that asks first. The dialog says what goes with the project
 * (submissions, files, scheme links) and what stays (applications, notes).
 */
export function DeleteProjectButton({
  id,
  title,
  impact,
  loadImpact,
  action,
  variant = "icon",
  className,
}: {
  id: string;
  title: string;
  /** Pass it when it is already known; otherwise pass loadImpact and it is fetched on open. */
  impact?: DeleteImpact;
  loadImpact?: (id: string) => Promise<DeleteImpact>;
  action: (formData: FormData) => Promise<void>;
  variant?: "icon" | "full";
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<DeleteImpact | null>(impact ?? null);

  // The dialog is only built once asked for, so a long list of projects stays light.
  useEffect(() => {
    if (open && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [open]);

  const openDialog = () => {
    setOpen(true);
    if (!loaded && loadImpact) {
      loadImpact(id)
        .then(setLoaded)
        .catch(() => setLoaded({ submissions: 0, files: 0, links: 0, applications: 0, notes: 0 }));
    }
  };

  const known = loaded;
  const removed = [
    known && known.submissions > 0 ? plural(known.submissions, "submission") : null,
    known && known.files > 0 ? plural(known.files, "file") : null,
    known && known.links > 0 ? plural(known.links, "scheme link") : null,
  ].filter(Boolean);
  const kept = [
    known && known.applications > 0 ? plural(known.applications, "application") : null,
    known && known.notes > 0 ? plural(known.notes, "research note") : null,
  ].filter(Boolean);

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        data-tip={`Delete “${title}”`}
        aria-label={`Delete project ${title}`}
        className={cn(
          variant === "icon"
            ? "rounded-md border border-line bg-surface p-1.5 text-ink-faint transition-colors hover:border-danger hover:text-danger"
            : "inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink-soft transition-colors hover:border-danger hover:text-danger",
          className,
        )}
      >
        <Trash2 className="size-3.5" />
        {variant === "full" ? "Delete project" : null}
      </button>
      {open ? (
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby={`delete-${id}`}
        className="m-auto w-[min(92vw,26rem)] rounded-lg border border-line-strong bg-surface p-5 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <h2 id={`delete-${id}`} className="font-serif text-lg font-semibold">
            Delete “{title}”?
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            {!known
              ? "Checking what goes with it…"
              : removed.length > 0
                ? `This permanently removes the project together with its ${removed.join(", ")}.`
                : "This permanently removes the project. It has no submissions, files or scheme links."}
            {kept.length > 0
              ? ` Its ${kept.join(" and ")} stay, but are no longer tied to a project.`
              : ""}
          </p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
            It cannot be undone, and importing from Submittable or FilmFreeway again will not bring it back.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              autoFocus
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-soft hover:border-ink hover:text-ink"
            >
              Keep project
            </button>
            <button
              type="submit"
              disabled={!known}
              className="rounded-md bg-red-600 px-3 disabled:opacity-50 py-1.5 text-[13px] font-medium text-white hover:bg-red-700"
            >
              Delete project
            </button>
          </div>
        </form>
      </dialog>
      ) : null}
    </>
  );
}
