"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type Result = void | { error?: string };
type Status = { kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string };

const TYPED = new Set(["text", "number", "url", "time", "search", "email"]);

function isTyped(element: EventTarget | null): element is HTMLInputElement | HTMLTextAreaElement {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && TYPED.has(element.type))
  );
}

/** What the server currently holds, as written on the fields by data-server. */
function serverState(form: HTMLFormElement): string {
  return JSON.stringify(
    Array.from(form.querySelectorAll<HTMLElement>("[data-server]"), (field) => field.dataset.server),
  );
}

/**
 * A settings form with no Save button. Ticks and keys save at once; typed fields
 * save after a pause, on Enter or when you leave them (data-commit="blur" fields
 * only on the last two). The whole form is sent each time, so the latest save wins,
 * with the names of the edited fields under "_changed".
 *
 * It deliberately does not use <form action>: React resets such a form after
 * saving, which can put the old value back on screen.
 *
 * Fields carry data-server so that a change made elsewhere (another card, a
 * switch of AI provider) shows up here once nothing is waiting to be saved.
 */
export function AutoSaveForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<Result>;
  className?: string;
  children: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const waiting = useRef<FormData | null>(null);
  const inFlight = useRef(0);
  const failed = useRef(false);
  const synced = useRef<string | null>(null);
  const changed = useRef(new Set<string>());
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const data = waiting.current;
    if (!data) return;
    waiting.current = null;
    for (const name of changed.current) data.append("_changed", name);
    changed.current.clear();
    failed.current = false;
    inFlight.current += 1;
    setStatus({ kind: "saving" });
    let message: string | undefined;
    try {
      message = (await action(data))?.error;
    } catch {
      message = "Not saved. Is the app still running?";
      failed.current = true;
    }
    inFlight.current -= 1;
    if (message) setStatus({ kind: "error", message });
    else if (inFlight.current === 0 && !waiting.current) setStatus({ kind: "saved" });
  }, [action]);

  const capture = () => {
    if (formRef.current) waiting.current = new FormData(formRef.current);
  };

  useEffect(() => {
    const form = formRef.current;
    if (!form || inFlight.current > 0 || waiting.current || failed.current) return;
    const state = serverState(form);
    if (synced.current !== null && synced.current !== state) {
      for (const field of form.querySelectorAll<HTMLInputElement>("[data-server]")) {
        const value = field.dataset.server ?? "";
        if (field.type === "checkbox" || field.type === "radio") field.checked = value === "true";
        else if (field !== document.activeElement) field.value = value;
      }
    }
    synced.current = state;
  });

  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      void flush();
    };
  }, [flush]);

  useEffect(() => {
    if (status.kind !== "saved") return;
    const hide = window.setTimeout(() => setStatus({ kind: "idle" }), 2000);
    return () => window.clearTimeout(hide);
  }, [status]);

  return (
    <form
      ref={formRef}
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        void flush();
      }}
      onChange={(event) => {
        const field = event.target as EventTarget as HTMLInputElement;
        if (field.name) changed.current.add(field.name);
        capture();
        window.clearTimeout(timer.current);
        if (!isTyped(field)) void flush();
        else if (field.dataset.commit !== "blur") timer.current = window.setTimeout(flush, 1000);
      }}
      onBlur={(event) => {
        if (isTyped(event.target)) void flush();
      }}
    >
      {children}
      <div
        role="status"
        aria-live="polite"
        className={cn(
          "save-note",
          status.kind === "idle" && "sr-only",
          status.kind === "error" && "save-note-error",
        )}
      >
        {status.kind === "saving" ? "saving…" : null}
        {status.kind === "saved" ? "saved ✓" : null}
        {status.kind === "error" ? (
          <>
            {status.message}
            <button
              type="button"
              className="ml-2 underline"
              onClick={() => {
                capture();
                void flush();
              }}
            >
              Try again
            </button>
          </>
        ) : null}
      </div>
    </form>
  );
}
