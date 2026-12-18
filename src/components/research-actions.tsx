"use client";

import { CalendarPlus, RefreshCw } from "lucide-react";
import { useTransition } from "react";

import { refreshSourcesAction } from "@/server/actions";

export function RefreshButton() {
  const [pending, startTransition] = useTransition();

  return (
    <button
      data-tip="Check every connected source for new calls and deadlines now"
      type="button"
      onClick={() => startTransition(async () => { await refreshSourcesAction(); })}
      disabled={pending}
      className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink disabled:opacity-60"
    >
      <RefreshCw className={pending ? "size-3.5 animate-spin" : "size-3.5"} />
      {pending ? "Checking…" : "Check now"}
    </button>
  );
}

export function CalendarButton() {
  return (
    <a
      href="/api/calendar"
      className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
      data-tip="Subscribe your calendar app to every deadline"
    >
      <CalendarPlus className="size-3.5" />
      Calendar
    </a>
  );
}
