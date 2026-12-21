"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { rememberScrollNow } from "@/components/tab-memory";
import { TAB_MEMORY_COOKIE, parseTabMemory, type TabSection } from "@/lib/tab-memory";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/todo", label: "Planning", section: "todo", hint: "Tasks, reminders, notes and a scratch pad" },
  { href: "/focus", label: "Focus", section: "focus", hint: "One thing at a time: the most timely next step" },
  { href: "/research", label: "Research", section: "research", hint: "Funding, publication and residency leads" },
  { href: "/projects", label: "Projects", section: "projects", hint: "The work itself" },
  { href: "/jobs", label: "Jobs", section: "jobs", hint: "Roles on arts and general job boards" },
  { href: "/apply", label: "Apply", section: "apply", hint: "Applications and submission packs" },
  { href: "/activity", label: "Activity", section: "activity", hint: "Everything sent, being prepared or shared, and who changed what" },
] as const;

/**
 * The section switcher, built as a row of hardware keys. Each key carries a
 * channel number and an LED in its section's colour; the active key sits
 * pressed in, with its LED lit. Sections the person's profile leaves out
 * (Settings → Your profile) are not drawn; the others are renumbered from 1.
 */
export function NavTabs({ hidden = [] }: { hidden?: readonly string[] }) {
  const pathname = usePathname();
  const router = useRouter();

  // A key for another section goes back to where that section was left (its
  // filters, an opened item); the key for the section you are in goes to its front page.
  const onKey = (event: React.MouseEvent<HTMLAnchorElement>, tab: (typeof TABS)[number], active: boolean) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    if (active) return;
    rememberScrollNow();
    const raw = document.cookie
      .split("; ")
      .find((part) => part.startsWith(`${TAB_MEMORY_COOKIE}=`))
      ?.slice(TAB_MEMORY_COOKIE.length + 1);
    const target = parseTabMemory(raw)[tab.section as TabSection];
    if (!target) return;
    event.preventDefault();
    router.push(target);
  };

  return (
    <nav
      aria-label="Sections"
      className="flex items-center gap-1 rounded-lg border border-line-strong bg-paper-deep p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)]"
    >
      {TABS.filter((tab) => !hidden.includes(tab.section)).map((tab, index) => {
        // Hidden sections (no jobs wanted, no Dublin/Berlin) are left out and the
        // rest are numbered 1, 2, 3... so the keys match ⌘1, ⌘2, ⌘3...
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            data-section={tab.section}
            onClick={(event) => onKey(event, tab, active)}
            aria-current={active ? "page" : undefined}
            data-tip={`${tab.hint} (⌘${index + 1})`}
            className={cn(
              "group flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2 min-[1400px]:gap-2 min-[1400px]:px-3 font-mono text-[12px] lowercase tracking-wide transition-[transform,box-shadow,background-color,color] duration-75",
              active
                ? "translate-y-px bg-ink text-paper shadow-none"
                : "bg-surface text-ink-soft shadow-[0_2px_0_0_var(--color-line-strong)] hover:text-ink active:translate-y-0.5 active:shadow-none",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "led transition-[background-color,box-shadow]",
                active
                  ? "bg-[var(--section-color)] shadow-[0_0_6px_1px_var(--section-color)]"
                  : "bg-line group-hover:bg-[var(--section-color)]",
              )}
            />
            <span className={cn("text-[10px] min-[1180px]:hidden min-[1400px]:inline", active ? "text-paper/60" : "text-ink-faint")}>
              {String(index + 1).padStart(2, "0")}
            </span>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
