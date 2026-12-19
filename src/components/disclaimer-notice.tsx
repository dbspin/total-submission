"use client";

import { useEffect, useRef } from "react";

import { acknowledgeDisclaimerAction } from "@/server/actions";
import { DISCLAIMER_POINTS, DISCLAIMER_TITLE } from "@/lib/disclaimer";

/**
 * Shown once, the first time the app opens. "I understand" remembers it in
 * Settings; the same words stay readable in Settings and in Help → About.
 * It has no close-by-Escape or backdrop click, so it can't be skipped by
 * accident.
 */
export function DisclaimerNotice({ show }: { show: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (show && ref.current && !ref.current.open) ref.current.showModal();
  }, [show]);

  if (!show) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby="disclaimer-title"
      onCancel={(event) => event.preventDefault()}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-lg border border-ink bg-surface p-0 text-ink shadow-[var(--shadow-key)] backdrop:bg-black/60"
    >
      <form action={acknowledgeDisclaimerAction} className="flex max-h-[85vh] flex-col">
        <div className="overflow-y-auto px-6 py-5">
          <p className="eyebrow">Before you start</p>
          <h2 id="disclaimer-title" className="mt-2 font-serif text-2xl leading-tight">
            {DISCLAIMER_TITLE}
          </h2>
          <dl className="mt-4 space-y-3">
            {DISCLAIMER_POINTS.map((point) => (
              <div key={point.term}>
                <dt className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.06em]">
                  {point.term}
                </dt>
                <dd className="mt-0.5 text-[13.5px] leading-relaxed text-ink-soft">{point.text}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[12px] text-ink-faint">
            You can read this again any time in Settings or in Help (the ? key).
          </p>
        </div>
        <div className="flex justify-end border-t border-line-strong bg-paper-deep px-6 py-3">
          <button
            type="submit"
            className="rounded-md border border-ink bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-ink shadow-[var(--shadow-key)] transition-transform active:translate-y-0.5"
          >
            I understand
          </button>
        </div>
      </form>
    </dialog>
  );
}
