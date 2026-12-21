"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import {
  TAB_MEMORY_COOKIE,
  TAB_SCROLL_KEY,
  parseTabMemory,
  rememberableUrl,
  sectionOf,
  serializeTabMemory,
} from "@/lib/tab-memory";

function readCookie(): string | undefined {
  return document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${TAB_MEMORY_COOKIE}=`))
    ?.slice(TAB_MEMORY_COOKIE.length + 1);
}

function readScroll(): Record<string, { url: string; y: number }> {
  try {
    return JSON.parse(sessionStorage.getItem(TAB_SCROLL_KEY) ?? "{}");
  } catch {
    return {};
  }
}

/** Notes how far the current page is scrolled; also called as a tab key is pressed, before the page changes. */
export function rememberScrollNow(): void {
  const section = sectionOf(window.location.pathname);
  if (!section) return;
  const url = rememberableUrl(window.location.pathname, window.location.search.slice(1)) ?? window.location.pathname;
  const all = readScroll();
  all[section] = { url, y: Math.round(window.scrollY) };
  sessionStorage.setItem(TAB_SCROLL_KEY, JSON.stringify(all));
}

/**
 * Notes the address and scroll position of the section being used, and puts
 * the scroll back when the person returns to the place they left.
 */
export function TabMemory() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const section = sectionOf(pathname);
  const url = rememberableUrl(pathname, search) ?? pathname;

  // The address: a session cookie, so the server can use it for ⌘1–⌘7 too.
  // A section's front page clears its entry, which is how a reset sticks.
  useEffect(() => {
    if (!section) return;
    const memory = parseTabMemory(readCookie());
    const remembered = rememberableUrl(pathname, search);
    if (remembered) memory[section] = remembered;
    else delete memory[section];
    document.cookie = `${TAB_MEMORY_COOKIE}=${serializeTabMemory(memory)}; path=/; samesite=lax`;
  }, [section, pathname, search]);

  // The scroll: put back on arrival at the address that was left, then noted as it changes.
  useEffect(() => {
    if (!section) return;
    const saved = readScroll()[section];
    let restoring = false;
    let timer: number | undefined;
    if (saved && saved.url === url && saved.y > 0) {
      restoring = true;
      let tries = 0;
      const attempt = () => {
        window.scrollTo(0, saved.y);
        // The page may still be filling in; try again for about a second.
        if (Math.abs(window.scrollY - saved.y) > 2 && ++tries < 20) timer = window.setTimeout(attempt, 50);
        else restoring = false;
      };
      timer = window.setTimeout(attempt, 0);
    }
    let pending: number | undefined;
    const onScroll = () => {
      if (restoring) return;
      window.clearTimeout(pending);
      pending = window.setTimeout(rememberScrollNow, 120);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(pending);
      window.clearTimeout(timer);
    };
  }, [section, url]);

  return null;
}
