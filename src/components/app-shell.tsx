import { Bell, CalendarDays } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { CelebrationHost } from "@/components/celebration-host";
import { HelpButton } from "@/components/help-panel";
import { NavTabs } from "@/components/nav-tabs";
import { SearchField } from "@/components/search-field";
import { TabMemory } from "@/components/tab-memory";
import { TooltipLayer } from "@/components/tooltip-layer";
import { CELEBRATION_KEY, SOUND_KEY, settingOn } from "@/lib/celebrate";
import { aiKeyAdded } from "@/server/llm/client";
import { getSetting } from "@/server/settings";
import { clearSampleDataAction, setLookAction } from "@/server/actions";
import { sampleDataLoaded } from "@/server/sample/sample-data";
import { hiddenSections, type SectionId } from "@/server/profile";
import { unreadNotificationCount } from "@/server/queries";

const SECTION_ORDER: (SectionId | "todo")[] = ["todo", "focus", "research", "projects", "jobs", "apply", "activity"];

export function AppShell({
  children,
  look,
}: {
  children: React.ReactNode;
  look: "field" | "loud";
}) {
  const unread = unreadNotificationCount();
  const hidden = hiddenSections();
  const sample = sampleDataLoaded();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-ink bg-paper/90 backdrop-blur-md">
        {/* One row from 1180px (the app window opens at 1280); narrower, the section keys drop to a second row. */}
        <div className="mx-auto flex min-h-16 max-w-[1400px] flex-wrap items-center gap-x-3 gap-y-2 px-5 py-2 min-[1180px]:flex-nowrap">
          <Link
            href="/focus"
            className="group flex shrink-0 items-center gap-2.5"
            aria-label="Total Submission — home"
            data-tip="Back to Focus"
          >
            <Wordmark />
          </Link>

          <div className="order-last flex w-full min-w-0 overflow-x-auto min-[1180px]:order-none min-[1180px]:w-auto min-[1180px]:shrink-0 min-[1180px]:overflow-visible">
            <NavTabs hidden={hidden} />
            <Suspense fallback={null}>
              <TabMemory />
            </Suspense>
          </div>

          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-2">
            <LookSwitch look={look} />

            <Suspense fallback={<div className="h-9 w-56 min-w-0" />}>
              <SearchField />
            </Suspense>

            {hidden.includes("events") ? null : (
              <Link
                href="/events"
                data-section="events"
                aria-label="Events"
                data-tip="Events: things to do in Dublin, Berlin and your places"
                aria-current={undefined}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-ink bg-surface text-ink transition-transform active:translate-y-0.5"
              >
                <CalendarDays className="size-4" />
              </Link>
            )}

            <HelpButton ai={aiKeyAdded()} />

            <Link
              href="/notifications"
              data-section="inbox"
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
              data-tip={unread > 0 ? `Notifications: ${unread} unread` : "Notifications: deadlines and news"}
              className="relative grid size-9 shrink-0 place-items-center rounded-full border border-ink bg-surface text-ink transition-transform active:translate-y-0.5"
            >
              <Bell className="size-4" />
              {unread > 0 ? (
                <span className="absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-sm border border-ink bg-accent px-1 font-mono text-[10px] font-semibold leading-4 text-ink">
                  {unread > 9 ? "9+" : unread}
                </span>
              ) : null}
            </Link>

            <Link
              href="/settings"
              data-section="settings"
              aria-label="Settings"
              data-tip="Settings (⌘,)"
              className="group grid size-9 shrink-0 place-items-center rounded-full border border-ink bg-surface transition-transform active:translate-y-0.5"
            >
              <Knob />
            </Link>
          </div>
        </div>
      </header>

      {sample ? (
        <div className="border-b border-ink bg-sun">
          <form
            action={clearSampleDataAction}
            className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-1 px-5 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-ink"
          >
            <span>Sample data: made-up items are showing. They stay on this Mac.</span>
            <button
              type="submit"
              className="ml-auto underline underline-offset-2"
              data-tip="Removes only the sample items. Anything you made stays"
            >
              Clear sample data
            </button>
          </form>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-5 py-8">{children}</main>

      {look === "loud" ? (
        <div aria-hidden className="loud-ticker">
          <div>
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i}>keep sending things out ✺ apply ✺ submit ✺ repeat ✺ </span>
            ))}
          </div>
        </div>
      ) : null}

      <footer className="border-t border-line-strong">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-1 px-5 py-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-faint">
          <span className="flex items-center gap-2">
            <span aria-hidden className="led bg-mint" />
            unit ts-01 · online
          </span>
          <span>{SECTION_ORDER.filter((section) => !(hidden as string[]).includes(section)).join(" → ")}</span>
          <span className="ml-auto">press ? for help · keep sending things out</span>
        </div>
      </footer>

      <TooltipLayer />
      <CelebrationHost
        sound={settingOn(getSetting(SOUND_KEY, "true"))}
        animation={settingOn(getSetting(CELEBRATION_KEY, "true"))}
      />
    </div>
  );
}

/** Four little squares (one per section colour) beside a stacked mono name. */
function Wordmark() {
  return (
    <>
      <span aria-hidden className="grid size-8 grid-cols-2 gap-[3px] rounded-md border border-ink bg-night p-[4px]">
        <span className="rounded-[1px] bg-accent" />
        <span className="rounded-[1px] bg-cobalt" />
        <span className="rounded-[1px] bg-sun" />
        <span className="rounded-[1px] bg-mint transition-transform group-hover:scale-75" />
      </span>
      <span className="flex flex-col font-mono text-[11px] font-semibold uppercase leading-[1.15] tracking-[0.16em] text-ink">
        <span>total</span>
        <span>submission</span>
      </span>
    </>
  );
}

/** A tiny rotary knob for Settings; it turns a notch on hover. */
function Knob() {
  return (
    <span
      aria-hidden
      className="relative block size-5 rounded-full border border-ink bg-paper-deep shadow-[inset_0_-2px_0_rgba(0,0,0,0.15)] transition-transform duration-200 group-hover:rotate-[60deg]"
    >
      <span className="absolute left-1/2 top-[2px] h-[7px] w-[2px] -translate-x-1/2 rounded-full bg-accent" />
    </span>
  );
}

/**
 * A two-position slide switch that flips the whole app between the calm
 * "field" look and the loud poster look. Stored in settings as ui.look.
 */
function LookSwitch({ look }: { look: "field" | "loud" }) {
  const loud = look === "loud";
  return (
    <form action={setLookAction} className="shrink-0">
      <input type="hidden" name="look" value={loud ? "field" : "loud"} />
      <button
        type="submit"
        data-tip={loud ? "Switch to the calm look" : "Switch to the loud look"}
        aria-label={loud ? "Look: loud. Switch to calm" : "Look: calm. Switch to loud"}
        className="look-switch flex h-9 items-center gap-2 px-1 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft"
      >
        <span className={loud ? "" : "text-ink"}>calm</span>
        <span
          aria-hidden
          className="relative block h-5 w-9 rounded-sm border border-ink bg-paper-deep shadow-[inset_0_1px_2px_rgba(0,0,0,0.25)]"
        >
          <span
            className={
              "absolute top-[2px] block h-[14px] w-4 rounded-[2px] border border-ink transition-[left,background-color] duration-150 " +
              (loud ? "left-[17px] bg-accent" : "left-[2px] bg-surface")
            }
          />
        </span>
        <span className={loud ? "text-ink" : ""}>loud</span>
      </button>
    </form>
  );
}
