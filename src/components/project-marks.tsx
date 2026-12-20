import { Hourglass, Paperclip } from "lucide-react";

import type { ProjectMark } from "@/server/queries";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Small flags on a project in the Projects view: files attached, and replies still to come. */
export function ProjectMarks({ mark }: { mark: ProjectMark | undefined }) {
  if (!mark) return null;
  const files = `${count(mark.files, "file")} attached`;
  const awaiting = `Awaiting a reply to ${count(mark.awaiting, "submission")}`;
  return (
    <span className="inline-flex items-center gap-1.5 align-middle">
      {mark.files > 0 ? (
        <span role="img" aria-label={files} data-tip={files} className="text-ink-soft">
          <Paperclip aria-hidden className="size-3.5" />
        </span>
      ) : null}
      {mark.awaiting > 0 ? (
        <span role="img" aria-label={awaiting} data-tip={awaiting} className="text-amber">
          <Hourglass aria-hidden className="size-3.5" />
        </span>
      ) : null}
    </span>
  );
}
