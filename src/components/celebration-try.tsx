"use client";

import { celebrate } from "@/lib/celebrate";

/** "Try it": plays the celebration with both halves on, so you can hear and see it. */
export function CelebrationTry() {
  return (
    <button
      type="button"
      onClick={() => celebrate({ sound: true, animation: true })}
      data-tip="Play it now (ignores the switches above)"
      className="rounded-md border border-line bg-surface px-3 py-1.5 text-[12.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
    >
      Try it
    </button>
  );
}
