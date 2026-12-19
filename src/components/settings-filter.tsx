"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Header search on the Settings page: hides every settings card whose title,
 * labels, descriptions, tooltips or help text don't contain all the words in ?q=,
 * and any group left empty. Works on the rendered page, so new sections are
 * covered without being listed here. Nothing is searched but the Settings page.
 */
export function SettingsFilter() {
  const query = (useSearchParams().get("q") ?? "").trim().toLowerCase();
  const [summary, setSummary] = useState<{ shown: number; total: number } | null>(null);

  useEffect(() => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-settings-root] section.card"));
    const groups = Array.from(document.querySelectorAll<HTMLElement>("[data-settings-group]"));
    const words = query.split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const card of cards) {
      let match = true;
      if (words.length) {
        const extra = Array.from(card.querySelectorAll<HTMLElement>("[data-tip],[title],[placeholder],[aria-label]"))
          .map((el) =>
            [el.dataset.tip, el.getAttribute("title"), el.getAttribute("placeholder"), el.getAttribute("aria-label")]
              .filter(Boolean)
              .join(" "),
          )
          .join(" ");
        const hay = `${card.textContent ?? ""} ${extra} ${card.dataset.keywords ?? ""}`.toLowerCase();
        match = words.every((word) => hay.includes(word));
      }
      card.hidden = !match;
      card.style.display = match ? "" : "none";
      if (match) shown += 1;
      // Open the matching card's collapsed parts so the hit is visible.
      if (match && words.length) card.querySelectorAll("details").forEach((d) => (d.open = true));
    }
    for (const group of groups) {
      const any = Array.from(group.querySelectorAll<HTMLElement>("section.card")).some((c) => !c.hidden);
      group.style.display = any ? "" : "none";
    }
    setSummary(words.length ? { shown, total: cards.length } : null);
  }, [query]);

  if (!summary) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink bg-surface px-4 py-2.5 text-[13px] text-ink">
      <span>
        {summary.shown === 0
          ? `No settings match “${query}”.`
          : `${summary.shown} of ${summary.total} settings sections match “${query}”.`}
      </span>
      <Link href="/settings" className="text-[12.5px] underline underline-offset-2">
        Clear search
      </Link>
    </div>
  );
}
