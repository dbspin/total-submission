import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

import { FocusTimer } from "@/components/focus-timer";
import { cn } from "@/lib/utils";
import { formatDate } from "@/server/format";
import {
  focusAddDeadlineAction,
  focusCompleteStepAction,
  focusDismissAction,
  focusMarkSentAction,
  focusSnoozeAction,
  focusEventPlannedAction,
  focusStartAction,
  focusStartJobAction,
  saveFocusSettingsAction,
} from "@/server/actions";
import { AutoSaveForm } from "@/components/auto-save-form";
import {
  FOCUS_KIND_LABELS,
  FOCUS_KIND_SINGULAR,
  FOCUS_KINDS,
  focusKinds,
  focusQueue,
  movedToday,
  DEFAULT_NUDGE_TIME,
  nudgeTime,
  type FocusItem,
} from "@/server/focus/service";

import { needsFirstRunSetup, profileUnset } from "@/server/profile";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<FocusItem["type"], string> = {
  application: "In progress",
  opportunity: "Open call",
  source: "Deadline unknown",
  job: "Starred job",
  event: "Starred event",
};

export default async function FocusPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string; after?: string; sent?: string; settings?: string; q?: string }>;
}) {
  // A brand-new install starts with the setup questions; the Mac app opens here.
  if (needsFirstRunSetup()) redirect("/welcome");
  const params = await searchParams;
  const kinds = focusKinds();
  const showSetupBanner = profileUnset();
  const search = (params.q ?? "").trim();
  const fullQueue = focusQueue(new Date(), kinds);
  const queue = search ? fullQueue.filter((item) => focusMatches(item, search)) : fullQueue;
  const qs = search ? `&q=${encodeURIComponent(search)}` : "";
  const moved = movedToday();
  const nudge = nudgeTime();

  // ?item= keeps Focus on something just started or ticked; ?after= is "show me another".
  let index = 0;
  if (params.item) {
    const pinned = queue.findIndex((item) => item.key === params.item);
    if (pinned >= 0) index = pinned;
  } else if (params.after) {
    const previous = queue.findIndex((item) => item.key === params.after);
    if (previous >= 0) index = (previous + 1) % queue.length;
  }
  const current = queue[index] ?? null;
  const rest = queue.filter((_, i) => i !== index);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <div className="max-w-md">
          <p className="eyebrow" data-section="focus" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Focus</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">One thing now</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            The single most timely thing to move forward. Do the step, push it back, or let it go,
            and the next one appears.
          </p>
        </div>
      </header>

      {showSetupBanner ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink bg-violet-soft px-4 py-3 text-[13px] text-ink">
          <span>
            New: tell the app what you make, whether you want jobs and where you apply, and it only
            shows what fits.
          </span>
          <Link
            href="/welcome"
            className="rounded-md border border-ink bg-surface px-3 py-1.5 text-[12.5px] font-medium"
            data-tip="Three quick questions, then an optional import from Submittable or FilmFreeway"
          >
            Set up
          </Link>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-faint">
        <span className="flex items-center gap-2">
          <span className="readout rounded-sm bg-night px-1.5 text-[13px] leading-5 text-sun">{moved}</span>
          moved today
        </span>
        <span>{rest.length} waiting behind this one</span>
      </div>

      {search ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink bg-surface px-4 py-2.5 text-[13px] text-ink">
          <span>
            {queue.length === 0
              ? `Nothing in Focus matches “${search}”.`
              : `${queue.length} of ${fullQueue.length} in Focus match “${search}”.`}
          </span>
          <Link href="/focus" className="text-[12.5px] underline underline-offset-2">
            Clear search
          </Link>
        </div>
      ) : null}

      {params.sent ? (
        <div className="rounded-md border border-ink bg-mint-soft px-4 py-3 text-sm text-ink">
          <span className="font-semibold">Sent.</span> That one&apos;s out of your hands now. A
          snapshot of what went out is on the Apply page.
        </div>
      ) : null}

      {current ? (
        <FocusCard item={current} />
      ) : search ? null : (
        <EmptyState hasFilters={kinds.length < FOCUS_KINDS.length} />
      )}

      {current && rest.length > 0 ? (
        <div className="flex justify-end">
          <Link
            href={`/focus?after=${encodeURIComponent(current.key)}${qs}`}
            className="text-[12.5px] text-ink-faint underline-offset-2 hover:text-ink hover:underline"
          >
            Not feeling this one? Show me another →
          </Link>
        </div>
      ) : null}

      {rest.length > 0 ? (
        <details className="card p-4">
          <summary className="cursor-pointer text-[12.5px] text-ink-soft">
            Peek at what&apos;s next ({Math.min(rest.length, 5)} of {rest.length})
          </summary>
          <ol className="mt-3 divide-y divide-line">
            {rest.slice(0, 5).map((item) => (
              <li key={item.key} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                <Link href={`/focus?item=${encodeURIComponent(item.key)}${qs}`} className="text-ink hover:underline">
                  {item.title}
                </Link>
                <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                  {item.daysLeft == null ? "no date" : item.daysLeft <= 0 ? "today" : `${item.daysLeft}d`}
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      <details className="card p-4" open={params.settings === "1"}>
        <summary data-tip="Choose what Focus offers and set a daily notification" className="cursor-pointer text-[12.5px] text-ink-soft">What Focus suggests</summary>
        <AutoSaveForm action={saveFocusSettingsAction} className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {FOCUS_KINDS.map((kind) => (
              <label key={kind} className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" name="kinds" value={kind} defaultChecked={kinds.includes(kind)} data-server={String(kinds.includes(kind))} />
                {FOCUS_KIND_LABELS[kind]}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-sm text-ink">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="nudge_on" defaultChecked={nudge !== "off"} data-server={String(nudge !== "off")} />
              Notify me of my one thing each day at
            </label>
            <input
              type="time"
              name="nudge_time"
              data-server={nudge === "off" ? DEFAULT_NUDGE_TIME : nudge}
              defaultValue={nudge === "off" ? DEFAULT_NUDGE_TIME : nudge}
              className="rounded-md border border-ink bg-surface px-2 py-1 text-sm text-ink"
            />
          </div>
          <p className="text-[12px] leading-relaxed text-ink-faint">
            The nudge is a line in Notifications, once a day, plus a Mac notification if you have those on in
            Settings; if the Mac is asleep then, it comes when it wakes. Festivals, residencies and writing calls get a small lift over general funding. Things you
            have already started always come before new calls at the same distance.
          </p>
        </AutoSaveForm>
      </details>
    </div>
  );
}

function focusMatches(item: FocusItem, query: string): boolean {
  const hay = [
    item.title,
    item.organisation,
    item.kind,
    FOCUS_KIND_SINGULAR[item.kind],
    TYPE_LABEL[item.type],
    item.summary,
    item.deadlineNote,
    item.step.verb,
    item.step.detail,
    ...item.reasons,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

function FocusCard({ item }: { item: FocusItem }) {
  const hidden = (
    <>
      <input type="hidden" name="subjectType" value={item.type} />
      <input type="hidden" name="subjectId" value={item.id} />
    </>
  );

  return (
    <article className="card overflow-hidden" data-section="focus">
      <div className="flex flex-wrap items-stretch border-b border-ink">
        <div className="flex-1 space-y-1 p-5">
          <p className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-faint">
            <span className="rounded-sm border border-ink bg-[var(--section-color)] px-1.5 py-0.5 text-ink">
              {FOCUS_KIND_SINGULAR[item.kind]}
            </span>
            <span>{TYPE_LABEL[item.type]}</span>
            {item.organisation ? <span>· {item.organisation}</span> : null}
          </p>
          <h2 className="font-serif text-2xl font-semibold leading-tight text-ink">{item.title}</h2>
          {item.summary ? (
            <p className="line-clamp-3 text-sm leading-relaxed text-ink-soft">{item.summary}</p>
          ) : null}
        </div>
        <Countdown item={item} />
      </div>

      <div className="space-y-4 p-5">
        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-faint">Next step</p>
          <p className="mt-1 text-xl font-semibold leading-snug text-ink">{item.step.verb}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{item.step.detail}</p>
          {item.progress && item.progress.total > 0 ? (
            <div className="mt-3 flex items-center gap-3">
              <div className="meter flex-1">
                <div
                  className="meter-fill bg-mint"
                  style={{ width: `${Math.round((item.progress.done / item.progress.total) * 100)}%` }}
                />
              </div>
              <span className="font-mono text-[11px] text-ink-faint">
                {item.progress.done}/{item.progress.total}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
          {item.url ? (
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-ink underline underline-offset-2"
            >
              Open their page <ArrowUpRight className="size-3.5" />
            </a>
          ) : null}
          {item.type === "application" ? (
            <Link href={`/apply/${item.id}`} className="text-ink underline underline-offset-2">
              Open the checklist
            </Link>
          ) : null}
          {item.type === "job" ? (
            <Link href={`/jobs/${item.id}`} className="text-ink underline underline-offset-2">
              Details and notes
            </Link>
          ) : null}
          {item.type === "opportunity" ? (
            <Link href={`/research/opportunities/${item.id}`} className="text-ink underline underline-offset-2">
              Details and notes
            </Link>
          ) : null}
        </div>

        <FocusTimer itemKey={item.key} suggestedMinutes={item.step.minutes} />

        <PrimaryAction item={item} hidden={hidden} />

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <span className="mr-1 text-[12px] text-ink-faint">Not now:</span>
          {[
            { days: 1, label: "Tomorrow" },
            { days: 3, label: "In 3 days" },
            { days: 7, label: "Next week" },
          ].map((choice) => (
            <form key={choice.days} action={focusSnoozeAction}>
              {hidden}
              <input type="hidden" name="days" value={choice.days} />
              <button
                data-tip={`Hide this until ${choice.days === 1 ? "tomorrow" : choice.days === 7 ? "next week" : "three days from now"}, then bring it back`}
                type="submit"
                className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-ink-soft hover:text-ink"
              >
                {choice.label}
              </button>
            </form>
          ))}
          <form action={focusDismissAction} className="ml-auto">
            {hidden}
            <button
              type="submit"
              data-tip={DISMISS_HINT[item.type]}
              className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-ink-soft hover:text-danger"
            >
              {DISMISS_LABEL[item.type]}
            </button>
          </form>
        </div>

        <div>
          <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-faint">Why this one</p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {item.reasons.map((reason) => (
              <li key={reason} className="rounded-sm border border-line bg-surface-muted px-1.5 py-0.5 text-[12px] text-ink-soft">
                {reason}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

const DISMISS_LABEL: Record<FocusItem["type"], string> = {
  opportunity: "Not for me",
  application: "Drop it",
  source: "Skip this season",
  job: "Not for me",
  event: "Not going",
};

const DISMISS_HINT: Record<FocusItem["type"], string> = {
  opportunity: "Moves the call to the bin; restore it from Research",
  application: "Marks the application withdrawn; change it back on the Apply page",
  source: "Stops suggesting this one for four months",
  job: "Removes the star from this job; star it again on Jobs to bring it back",
  event: "Removes the star from this event; star it again on Events to bring it back",
};

const PRIMARY =
  "rounded-md border border-ink bg-[var(--section-color)] px-4 py-2.5 text-sm font-semibold text-ink shadow-[var(--shadow-key)] transition-transform active:translate-y-0.5";

function PrimaryAction({ item, hidden }: { item: FocusItem; hidden: React.ReactNode }) {
  if (item.type === "job") {
    return (
      <form action={focusStartJobAction}>
        {hidden}
        <button data-tip="Makes an application with a checklist for this job, then shows its first step" type="submit" className={PRIMARY}>
          Yes, start the application
        </button>
      </form>
    );
  }

  if (item.type === "event") {
    return (
      <form action={focusEventPlannedAction}>
        {hidden}
        <button data-tip="Ticks it off here and takes the star off the event" type="submit" className={PRIMARY}>
          Sorted, tick it off
        </button>
      </form>
    );
  }

  if (item.type === "opportunity") {
    return (
      <form action={focusStartAction}>
        {hidden}
        <button data-tip="Makes an application with a checklist for this call, then shows its first step" type="submit" className={PRIMARY}>
          Yes, start it
        </button>
      </form>
    );
  }

  if (item.type === "application") {
    if (item.requirementId) {
      return (
        <form action={focusCompleteStepAction}>
          {hidden}
          <input type="hidden" name="requirementId" value={item.requirementId} />
          <button data-tip="Ticks this item off the application's checklist" type="submit" className={PRIMARY}>
            Done, tick it off
          </button>
        </form>
      );
    }
    if (item.progress && item.progress.total > 0) {
      return (
        <form action={focusMarkSentAction}>
          {hidden}
          <button data-tip="Marks the application submitted and keeps a copy of what went out" type="submit" className={PRIMARY}>
            I&apos;ve sent it
          </button>
        </form>
      );
    }
    return (
      <Link href={`/apply/${item.id}`} className={cn(PRIMARY, "inline-block")}>
        Open the checklist
      </Link>
    );
  }

  return (
    <form action={focusAddDeadlineAction} className="space-y-2">
      {hidden}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[12px] text-ink-faint">
          Closing date
          <input
            type="date"
            name="closesOn"
            required
            className="rounded-md border border-ink bg-surface px-2 py-1.5 text-sm text-ink"
          />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-[12px] text-ink-faint">
          What it is (optional)
          <input
            type="text"
            name="title"
            placeholder="e.g. Short film submissions 2027"
            className="rounded-md border border-ink bg-surface px-2 py-1.5 text-sm text-ink"
          />
        </label>
        <button data-tip="Records the closing date, so this lines up with the other deadlines" type="submit" className={PRIMARY}>
          Save the deadline
        </button>
      </div>
    </form>
  );
}

function Countdown({ item }: { item: FocusItem }) {
  const days = item.daysLeft;
  const big = days == null ? "?" : days <= 0 ? "0" : String(days);
  const today = item.type === "event" ? "today" : "closes today";
  const unit = days == null ? "no date yet" : days === 1 ? "day left" : days <= 0 ? today : "days left";
  return (
    <div
      className={cn(
        "flex min-w-36 flex-col items-center justify-center border-l border-ink px-5 py-4 text-center",
        days != null && days <= 7 ? "bg-danger-soft" : "bg-paper-deep",
      )}
    >
      <span className="readout text-5xl font-semibold leading-none text-ink">{big}</span>
      <span className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-faint">{unit}</span>
      {item.closesAt ? <span className="mt-1 text-[11.5px] text-ink-soft">{formatDate(item.closesAt)}</span> : null}
    </div>
  );
}

function EmptyState({ hasFilters }: { hasFilters: boolean }) {
  return (
    <div className="card px-6 py-14 text-center">
      <p className="font-serif text-lg text-ink">Nothing needs you right now</p>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
        Every open call has been started, pushed back or let go, and every festival and residency
        has a deadline on file. New calls from Research will turn up here on their own.
        {hasFilters ? " Some kinds are switched off below." : ""}
      </p>
      <Link href="/research" className="mt-4 inline-block text-[12.5px] text-ink underline underline-offset-2">
        Browse Research instead
      </Link>
    </div>
  );
}
