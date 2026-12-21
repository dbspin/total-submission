"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const SCOPES: Record<string, { path: string; noun: string }> = {
  research: { path: "/research", noun: "research" },
  projects: { path: "/projects", noun: "projects" },
  jobs: { path: "/jobs", noun: "jobs" },
  apply: { path: "/apply", noun: "applications" },
  events: { path: "/events", noun: "events" },
  focus: { path: "/focus", noun: "focus" },
  activity: { path: "/activity", noun: "activity" },
  settings: { path: "/settings", noun: "settings" },
};

/**
 * Header search, scoped to the tab you are on: Focus, Projects, Jobs, Apply,
 * Activity, Events and Settings each search their own page. Anywhere else (Notifications,
 * Welcome) it searches Research. There is no search across the whole app.
 */
export function SearchField() {
  const router = useRouter();
  const params = useSearchParams();
  const pathname = usePathname();
  const scope = SCOPES[pathname.split("/")[1] ?? ""] ?? SCOPES.research;
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(params.get("q") ?? "");

  // Follow the address: a new tab or a cleared search resets the box.
  const urlQuery = params.get("q") ?? "";
  useEffect(() => {
    setValue(urlQuery);
  }, [urlQuery, pathname]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const query = value.trim();
        router.push(query ? `${scope.path}?q=${encodeURIComponent(query)}` : scope.path);
      }}
      className="group relative flex w-64 min-w-24 shrink items-center focus-within:w-72"
    >
      <Search
        aria-hidden
        className="pointer-events-none absolute left-2.5 size-4 text-ink-faint"
      />
      <input spellCheck={false} autoCorrect="off" autoCapitalize="off"
        ref={inputRef}
        type="search"
        name="q"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={`Search ${scope.noun}`}
        aria-label={`Search ${scope.noun}`}
        data-tip={`Search ${scope.noun} on this tab (⌘K)`}
        className="h-9 w-full min-w-0 rounded-md border border-line-strong bg-surface pl-8 pr-14 font-mono text-[12.5px] text-ink placeholder:lowercase placeholder:text-ink-faint focus:outline-none"
      />
      <kbd className="pointer-events-none absolute right-2 hidden rounded-sm border border-line-strong bg-paper-deep px-1.5 py-0.5 font-mono text-[10px] text-ink-faint sm:block">
        ⌘K
      </kbd>
    </form>
  );
}
