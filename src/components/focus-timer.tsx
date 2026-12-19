"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

const CHOICES = [5, 15, 25] as const;
const STORAGE_KEY = "focus.timer";

type Stored = { itemKey: string; endsAt: number; minutes: number };

/**
 * A sprint timer for the one thing on screen. Starting it is the hard part,
 * so it starts with one press and survives a reload. When it runs out it says
 * so on the page and in the tab title, and goes no further: no sound, no nag.
 */
export function FocusTimer({ itemKey, suggestedMinutes }: { itemKey: string; suggestedMinutes: number }) {
  const defaultMinutes = CHOICES.reduce((best, m) =>
    Math.abs(m - suggestedMinutes) < Math.abs(best - suggestedMinutes) ? m : best,
  );
  const [minutes, setMinutes] = useState<number>(defaultMinutes);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const originalTitle = useRef<string | null>(null);

  // Pick a running sprint back up after a reload, if it was for this item.
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Stored | null;
      if (stored && stored.itemKey === itemKey && stored.endsAt > Date.now() - 60 * 60_000) {
        setEndsAt(stored.endsAt);
        setMinutes(stored.minutes);
      }
    } catch {
      // ignore a damaged entry
    }
  }, [itemKey]);

  useEffect(() => {
    if (endsAt == null) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [endsAt]);

  const remaining = endsAt == null ? null : Math.max(0, endsAt - now);
  const finished = remaining === 0;

  useEffect(() => {
    if (originalTitle.current == null) originalTitle.current = document.title;
    if (remaining == null) {
      document.title = originalTitle.current;
      return;
    }
    document.title = finished ? "Time's up · Focus" : `${format(remaining)} · Focus`;
    return () => {
      if (originalTitle.current != null) document.title = originalTitle.current;
    };
  }, [remaining, finished]);

  function start(length: number) {
    const end = Date.now() + length * 60_000;
    setMinutes(length);
    setEndsAt(end);
    setNow(Date.now());
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ itemKey, endsAt: end, minutes: length }));
  }

  function stop() {
    setEndsAt(null);
    localStorage.removeItem(STORAGE_KEY);
  }

  if (remaining == null) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          data-tip="A countdown for just this step. It stays quiet; the window title shows the time"
          type="button"
          onClick={() => start(minutes)}
          className="rounded-md border border-ink bg-ink px-3 py-2 font-mono text-[12px] font-semibold uppercase tracking-wide text-paper shadow-[var(--shadow-key)] transition-transform active:translate-y-0.5"
        >
          Start a {minutes}-minute sprint
        </button>
        <span className="flex items-center gap-1" role="group" aria-label="Sprint length">
          {CHOICES.map((choice) => (
            <button
              data-tip={`Make the sprint ${choice} minutes`}
              key={choice}
              type="button"
              aria-pressed={choice === minutes}
              onClick={() => setMinutes(choice)}
              className={cn(
                "rounded-sm border px-2 py-1 font-mono text-[11px]",
                choice === minutes
                  ? "border-ink bg-sun text-ink"
                  : "border-line bg-surface text-ink-faint hover:text-ink",
              )}
            >
              {choice}m
            </button>
          ))}
        </span>
      </div>
    );
  }

  const fraction = endsAt == null ? 0 : 1 - remaining / (minutes * 60_000);

  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "readout rounded-sm px-2 py-1 text-2xl leading-none",
            finished ? "bg-mint text-ink" : "bg-night text-sun",
          )}
        >
          {finished ? "00:00" : format(remaining)}
        </span>
        {finished ? (
          <span className="text-sm font-medium text-ink">
            Time&apos;s up. Tick it off if it&apos;s done, or go again.
          </span>
        ) : (
          <span className="text-sm text-ink-soft">Just this one thing until the timer ends.</span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {finished ? (
            <button
              data-tip="Run the same timer again"
              type="button"
              onClick={() => start(minutes)}
              className="rounded-md border border-ink bg-surface px-2.5 py-1.5 text-[12px] text-ink"
            >
              Another {minutes} minutes
            </button>
          ) : null}
          <button
            data-tip={finished ? "Put the timer away" : "Stop the timer early"}
            type="button"
            onClick={stop}
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink-soft hover:text-ink"
          >
            {finished ? "Clear" : "Stop"}
          </button>
        </span>
      </div>
      <div className="meter">
        <div className="meter-fill bg-[var(--section-color)]" style={{ width: `${Math.min(100, fraction * 100)}%` }} />
      </div>
    </div>
  );
}

function format(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
