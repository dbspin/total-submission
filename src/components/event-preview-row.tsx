"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import { OriginalPreview } from "@/components/original-preview";
import { cn } from "@/lib/utils";

/**
 * One row of the Events list with a "Preview" toggle. The row itself is passed
 * in as children (server-rendered); the preview opens underneath it.
 */
export function EventPreviewRow({
  id,
  url,
  title,
  children,
}: {
  id: string;
  url: string;
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="transition-colors hover:bg-surface-muted">
      <div className="flex items-center gap-3 pr-3">
        {children}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={`${open ? "Hide" : "Preview"} ${title}`}
          data-tip={open ? "Close the preview" : "Read the event's page here, without leaving the app"}
          className={cn(
            "grid size-7 place-items-center rounded-md transition-colors",
            open ? "bg-ink text-surface" : "text-ink-faint hover:bg-surface-muted hover:text-ink",
          )}
        >
          {open ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        </button>
      </div>
      {open ? (
        <div className="px-4 pb-3">
          <OriginalPreview kind="event" id={id} url={url} openLabel="Open event page" defaultOpen hideControls />
        </div>
      ) : null}
    </li>
  );
}
