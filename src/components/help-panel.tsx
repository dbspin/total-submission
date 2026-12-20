"use client";

import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { HELP_TOPICS, topicForPath } from "@/components/help-content";
import { reportProblemUrl, type AppFacts } from "@/lib/report-problem";
import { cn } from "@/lib/utils";

/**
 * The "?" key in the header and the help panel it opens.
 *
 * The panel slides in from the right as a modal dialog and opens on the topic
 * for the page you're on; the row of keys at its top reaches every other
 * topic. Pressing "?" anywhere outside a text field opens it too, and Escape
 * closes it.
 */
export function HelpButton({ ai }: { ai: boolean }) {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [topicId, setTopicId] = useState(() => topicForPath(pathname));
  const [facts, setFacts] = useState<AppFacts | undefined>();

  // Version and macOS version only, for the Report a problem link.
  useEffect(() => {
    fetch("/api/report-problem")
      .then((response) => (response.ok ? response.json() : undefined))
      .then((data) => data && setFacts(data))
      .catch(() => undefined);
  }, []);

  const open = useCallback(() => {
    setTopicId(topicForPath(pathname));
    dialogRef.current?.showModal();
  }, [pathname]);

  const close = () => dialogRef.current?.close();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      if (dialogRef.current?.open) close();
      else open();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const topic = HELP_TOPICS.find((entry) => entry.id === topicId) ?? HELP_TOPICS[0];

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Help: how this app works"
        aria-haspopup="dialog"
        data-tip="How this works (press ?)"
        className="help-key grid size-9 shrink-0 place-items-center rounded-full border border-ink bg-surface font-mono text-[15px] font-bold text-ink transition-transform active:translate-y-0.5"
      >
        ?
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="help-title"
        className="help-panel"
        onClick={(event) => {
          // A click on the backdrop (the dialog itself, outside its panel) closes it.
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-ink bg-ink px-5 py-3 text-paper">
            <span className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em]">
              <span aria-hidden className="led bg-accent shadow-[0_0_6px_1px_var(--color-accent)]" />
              help · how this works
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Close help"
              data-tip="Close (Esc)"
              className="grid size-8 place-items-center rounded-md border border-paper/30 text-paper transition-colors hover:bg-paper/10"
            >
              <X className="size-4" />
            </button>
          </div>

          <nav aria-label="Help topics" className="flex flex-wrap gap-1.5 border-b border-line-strong bg-paper-deep px-5 py-3">
            {HELP_TOPICS.map((entry) => {
              const active = entry.id === topic.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  data-section={entry.section}
                  aria-pressed={active}
                  onClick={() => setTopicId(entry.id)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] lowercase tracking-wide transition-colors",
                    active
                      ? "border-ink bg-ink text-paper"
                      : "border-line-strong bg-surface text-ink-soft hover:text-ink",
                  )}
                >
                  <span
                    aria-hidden
                    className="led bg-[var(--section-color)]"
                    style={active && entry.section === "settings" ? { background: "var(--color-paper)" } : undefined}
                  />
                  {entry.label}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 overflow-y-auto px-5 py-5" data-section={topic.section}>
            <p className="eyebrow">{topic.label}</p>
            <h2 id="help-title" className="mt-2 text-2xl font-bold leading-tight tracking-tight text-ink">
              {topic.title}
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-ink-soft">{topic.intro}</p>

            <dl className="mt-5 divide-y divide-line border-y border-line">
              {topic.items.filter((item) => ai || !item.ai).map((item) => (
                <div key={item.term} className="grid gap-1 py-3 sm:grid-cols-[9.5rem_1fr] sm:gap-4">
                  <dt className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink">
                    {item.term}
                  </dt>
                  <dd className="text-[13.5px] leading-relaxed text-ink-soft">{(!ai && item.withoutAi) || item.text}
                    {item.link && (
                      <>
                        {" "}
                        <a href={item.link.href} target="_blank" rel="noreferrer" className="font-semibold text-ink underline">
                          {item.link.label}
                        </a>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-line-strong bg-paper-deep px-5 py-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">
            <span>rest on any button for a hint · press ? to open or close</span>
            <a
              href={reportProblemUrl(facts)}
              target="_blank"
              rel="noreferrer"
              data-tip="Opens a new issue on GitHub in your browser. You edit it before sending."
              className="shrink-0 rounded-md border border-ink bg-surface px-2 py-1 font-semibold text-ink hover:bg-paper"
            >
              Report a problem
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
