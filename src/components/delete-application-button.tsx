"use client";

import { Trash2 } from "lucide-react";
import { useRef } from "react";

import { cn } from "@/lib/utils";

export type ApplicationImpact = { checklist: number; snapshots: number; files: number; shared: "own" | "project" | null };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A delete button for an application that asks first and says what goes with it. */
export function DeleteApplicationButton({
  id,
  title,
  impact,
  action,
  back = "/apply",
  variant = "icon",
  className,
}: {
  id: string;
  title: string;
  impact: ApplicationImpact;
  action: (formData: FormData) => Promise<void>;
  back?: "/apply" | "/activity";
  variant?: "icon" | "full";
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const removed = [
    impact.checklist > 0 ? plural(impact.checklist, "checklist item") : null,
    impact.snapshots > 0 ? plural(impact.snapshots, "snapshot") : null,
    impact.files > 0 ? plural(impact.files, "attached file") : null,
  ].filter(Boolean);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        data-tip={`Delete “${title}”`}
        aria-label={`Delete application ${title}`}
        className={cn(
          variant === "icon"
            ? "rounded-md border border-line bg-surface p-1 text-ink-faint transition-colors hover:border-danger hover:text-danger"
            : "inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink-soft transition-colors hover:border-danger hover:text-danger",
          className,
        )}
      >
        <Trash2 className="size-3.5" />
        {variant === "full" ? "Delete application" : null}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`delete-app-${id}`}
        className="m-auto w-[min(92vw,26rem)] rounded-lg border border-line-strong bg-surface p-5 text-ink shadow-xl backdrop:bg-black/40"
      >
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="back" value={back} />
          <h2 id={`delete-app-${id}`} className="font-serif text-lg font-semibold">
            Delete “{title}”?
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
            {removed.length > 0
              ? `This permanently removes the application together with its ${removed.join(", ")}.`
              : "This permanently removes the application."}{" "}
            The funding call or job it came from stays in Research or Jobs.
          </p>
          {impact.shared === "own" ? (
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
              It is shared. Sharing stops on this Mac; the other people keep their copy.
            </p>
          ) : impact.shared === "project" ? (
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
              It is shared through its project, so the deletion reaches the other people on their next sync.
            </p>
          ) : null}
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">It cannot be undone.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              autoFocus
              className="rounded-md border border-line px-3 py-1.5 text-[13px] text-ink-soft hover:border-ink hover:text-ink"
            >
              Keep application
            </button>
            <button
              type="submit"
              className="rounded-md bg-red-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-red-700"
            >
              Delete application
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
