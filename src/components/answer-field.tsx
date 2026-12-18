"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

/**
 * Answer box with a live word count.
 *
 * Funder and employer limits are strict, so the count updates as you type and
 * turns amber the moment you exceed it — no surprises at submission.
 */
export function AnswerField({
  name,
  defaultValue,
  wordLimit,
  placeholder,
}: {
  name: string;
  defaultValue: string;
  wordLimit: number | null;
  placeholder?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const words = value.trim().length === 0 ? 0 : value.trim().split(/\s+/).length;
  const over = wordLimit !== null && words > wordLimit;

  return (
    <div>
      <textarea
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        rows={4}
        placeholder={placeholder}
        className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-2 text-[13px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
      />
      <p
        className={cn(
          "mt-1 text-right text-[11px] tabular-nums",
          over ? "text-danger" : "text-ink-faint",
        )}
        aria-live="polite"
      >
        {words}
        {wordLimit !== null ? ` / ${wordLimit}` : ""} words
        {over ? " — over the limit" : ""}
      </p>
    </div>
  );
}
