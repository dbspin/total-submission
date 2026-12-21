import Link from "next/link";
import { Check, FolderSync, RotateCcw, Trash2, Users, X } from "lucide-react";

import { AutoSaveForm } from "@/components/auto-save-form";
import { inputClass, labelClass } from "@/components/settings-ui";
import { fmtDate } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { applicationDeletionImpact } from "@/server/applications/service";
import { clearActivityAction, deleteApplicationAction, markActivitySeenAction, removeActivityEntryAction, restoreChangeAction, saveActivityNameAction, syncSharedAllAction } from "@/server/actions";
import { listPipeline, listSharedSummaries, STATUS_WORDS, type PipelineItem, type Stage } from "@/server/activity/pipeline";
import { getFormatPrefs } from "@/server/format";
import { KIND_WORDS, recentActivity, seenAt, type ActivityEntry } from "@/server/shared/activity";
import { deviceIdentity } from "@/server/sync/engine";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "all", label: "Everything", tip: "Applications and submissions in every state" },
  { key: "preparing", label: "Preparing", tip: "Applications you have not sent yet" },
  { key: "submitted", label: "Submitted", tip: "Sent and waiting to hear back" },
  { key: "decided", label: "Decided", tip: "Awarded, accepted, unsuccessful or withdrawn" },
  { key: "shared", label: "Shared", tip: "Anything you are working on with someone else" },
] as const;

const STAGE_LED: Record<Stage, string> = { preparing: "bg-sun", submitted: "bg-accent", decided: "bg-mint" };
const STAGE_TITLE: Record<Stage, string> = {
  preparing: "Preparing to submit",
  submitted: "Submitted, waiting",
  decided: "Decided",
};

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string; note?: string; q?: string }>;
}) {
  const { show: rawShow, note, q: rawQ } = await searchParams;
  const q = (rawQ ?? "").trim();
  const needle = q.toLowerCase();
  const show = FILTERS.some((f) => f.key === rawShow) ? (rawShow as (typeof FILTERS)[number]["key"]) : "all";
  const fmt = getFormatPrefs();
  const when = (ms: number, withTime = false) =>
    fmtDate(new Date(ms), fmt, withTime ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" });

  const everything = listPipeline();
  const all = needle ? everything.filter((item) => pipelineText(item).includes(needle)) : everything;
  const items = all.filter((item) => (show === "all" ? true : show === "shared" ? item.sharedWith !== null : item.stage === show));
  const counts = {
    all: all.length,
    preparing: all.filter((i) => i.stage === "preparing").length,
    submitted: all.filter((i) => i.stage === "submitted").length,
    decided: all.filter((i) => i.stage === "decided").length,
    shared: all.filter((i) => i.sharedWith !== null).length,
  };
  const spaces = listSharedSummaries();
  const allEntries = recentActivity(60);
  const entries = needle ? allEntries.filter((entry) => sentence(entry).toLowerCase().includes(needle)) : allEntries;
  const seen = seenAt();
  const fresh = entries.filter((entry) => !entry.mine && entry.at > seen).length;
  const me = deviceIdentity();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="activity" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Activity</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">Out the door</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {everything.length === 0
              ? "Applications you prepare and work you send out show up here, with who changed what on anything you share."
              : `${counts.preparing} being prepared · ${counts.submitted} waiting to hear · ${counts.decided} decided · ${spaces.length} shared.`}
          </p>
        </div>
        <form action={syncSharedAllAction}>
          <button
            type="submit"
            disabled={spaces.length === 0}
            data-tip={spaces.length === 0 ? "Nothing is shared yet" : "Swap changes with the people you share with now"}
            className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50"
          >
            <FolderSync className="size-3.5" /> Sync shared
          </button>
        </form>
      </header>

      {q ? (
        <p className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          <span>
            Showing activity matching “{q}”: {all.length} {all.length === 1 ? "application or submission" : "applications and submissions"}, {entries.length} {entries.length === 1 ? "change" : "changes"}.
          </span>
          <Link href="/activity" className="ml-auto text-ink underline underline-offset-2">
            Clear search
          </Link>
        </p>
      ) : null}

      {note ? <p className="rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">{note}</p> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <nav aria-label="Filter" className="flex flex-wrap gap-1.5">
            {FILTERS.map((filter) => (
              <Link
                key={filter.key}
                href={activityHref(filter.key, q)}
                data-tip={filter.tip}
                aria-current={show === filter.key ? "true" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[12px] lowercase transition-colors",
                  show === filter.key
                    ? "border-ink bg-ink text-paper"
                    : "border-line-strong bg-surface text-ink-soft hover:border-ink hover:text-ink",
                )}
              >
                {filter.label}
                <span className={show === filter.key ? "text-paper/60" : "text-ink-faint"}>{counts[filter.key]}</span>
              </Link>
            ))}
          </nav>

          {items.length === 0 ? (
            <div className="card px-6 py-12 text-center">
              <p className="font-serif text-lg text-ink">{q ? "Nothing matches" : show === "all" ? "Nothing in flight yet" : "Nothing here"}</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
                {q
                  ? "Try a different word, or clear the search."
                  : show === "shared"
                  ? "Share a project or an application from its page, or join one in Settings, and it shows here."
                  : "Start an application from Research or Jobs, or log a submission on a project, and it lands here."}
              </p>
            </div>
          ) : (
            (["preparing", "submitted", "decided"] as const).map((stage) => {
              const group = items.filter((item) => item.stage === stage);
              if (group.length === 0) return null;
              return (
                <section key={stage} className="card p-3">
                  <h2 className="flex items-center gap-2 border-b border-line pb-2 text-[11px] font-semibold uppercase tracking-wide text-ink">
                    <span aria-hidden className={`led ${STAGE_LED[stage]}`} />
                    {STAGE_TITLE[stage]}
                    <span className="readout ml-auto grid min-w-6 place-items-center rounded-sm bg-ink px-1 text-[11px] leading-5 text-paper">
                      {group.length}
                    </span>
                  </h2>
                  <ul className="divide-y divide-line">
                    {group.map((item) => (
                      <PipelineRow key={item.key} item={item} when={when} />
                    ))}
                  </ul>
                </section>
              );
            })
          )}
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="flex items-center gap-1.5 font-serif text-sm font-semibold text-ink">
              <Users className="size-3.5" /> Shared with others
            </h2>
            {spaces.length === 0 ? (
              <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
                Nothing shared yet. Open a project or an application and use Share, or join one in Settings.
              </p>
            ) : (
              <ul className="mt-2 space-y-2.5">
                {spaces.map((space) => (
                  <li key={space.id} className="text-[12px]">
                    <Link href={space.href} className="font-medium text-ink underline underline-offset-2">
                      {space.title}
                    </Link>
                    <span className="text-ink-faint"> · {space.kind}</span>
                    <p className="text-[11.5px] text-ink-soft">
                      {space.people.length > 0 ? `with ${space.people.join(", ")}` : "nobody else has joined yet"}
                      {space.lastChangeAt ? ` · last change ${when(space.lastChangeAt)}` : ""}
                    </p>
                    {space.clashes > 0 ? (
                      <Link href={space.href} className="text-[11.5px] text-amber underline underline-offset-2">
                        {space.clashes} {space.clashes === 1 ? "clash needs" : "clashes need"} your decision
                      </Link>
                    ) : null}
                    {space.problem ? <p className="text-[11.5px] text-danger">{space.problem}</p> : null}
                  </li>
                ))}
              </ul>
            )}
            <AutoSaveForm action={saveActivityNameAction} className="mt-3 border-t border-line pt-3">
              <label htmlFor="activity_name" className={labelClass}>
                Your name beside your changes
              </label>
              <input
                id="activity_name"
                name="device_name"
                type="text"
                defaultValue={me.name}
                data-server={me.name}
                data-commit="blur"
                data-tip="Other people see this next to what you changed. It is also the name of this Mac in Sync"
                className={cn(inputClass, "mt-1.5")}
              />
            </AutoSaveForm>
          </section>

          <section className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-sm font-semibold text-ink">
                Changes{fresh > 0 ? <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 font-mono text-[10.5px] text-on-signal">{fresh} new</span> : null}
              </h2>
              <div className="flex items-center gap-1.5">
              {entries.length > 0 ? (
                <form action={clearActivityAction}>
                  <button
                    type="submit"
                    data-tip="Empty this list. It only removes the history, never the items themselves"
                    className="flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-danger hover:text-danger"
                  >
                    <Trash2 className="size-3" /> Clear
                  </button>
                </form>
              ) : null}
              {fresh > 0 ? (
                <form action={markActivitySeenAction}>
                  <button
                    type="submit"
                    data-tip="Clear the highlight on everything shown here"
                    className="flex items-center gap-1 rounded-md border border-line bg-surface px-2 py-1 text-[11.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                  >
                    <Check className="size-3" /> Mark seen
                  </button>
                </form>
              ) : null}
              </div>
            </div>
            {q && allEntries.length > 0 && entries.length === 0 ? (
              <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">No changes match “{q}”.</p>
            ) : entries.length === 0 ? (
              <p className="mt-2 text-[12px] leading-relaxed text-ink-faint">
                Who changed what, and when, appears here once you share something. It starts from the moment you
                start sharing or join.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {entries.map((entry) => (
                  <ChangeRow key={entry.id} entry={entry} isNew={!entry.mine && entry.at > seen} when={when} />
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

function activityHref(show: string, q: string): string {
  const parts = [show === "all" ? "" : `show=${show}`, q ? `q=${encodeURIComponent(q)}` : ""].filter(Boolean);
  return parts.length ? `/activity?${parts.join("&")}` : "/activity";
}

/** Everything a row shows, lower-cased, for the Activity search. */
function pipelineText(item: PipelineItem): string {
  return [
    item.title,
    item.detail,
    item.kind === "submission" ? "submission" : "application",
    STATUS_WORDS[item.status] ?? item.status,
    item.stage,
    ...(item.sharedWith ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function PipelineRow({ item, when }: { item: PipelineItem; when: (ms: number) => string }) {
  return (
    <li className="flex items-center gap-2">
      <Link href={item.href} className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 transition-colors hover:bg-surface-muted">
        <span className="min-w-0 flex-1">
          <span className="block font-serif text-[13.5px] font-semibold leading-snug text-ink">{item.title}</span>
          <span className="block truncate text-[11.5px] text-ink-soft">
            {item.kind === "submission" ? "Submission" : "Application"}
            {item.detail ? ` · ${item.detail}` : ""}
          </span>
        </span>
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[11px] text-ink-faint">
          {item.total !== null && item.stage === "preparing" ? (
            <span>
              {item.done}/{item.total} done
            </span>
          ) : null}
          {item.date && item.dateLabel ? (
            <span>
              {item.dateLabel} {when(item.date)}
            </span>
          ) : null}
          {item.sharedWith !== null ? (
            <span
              className="rounded-full border border-line-strong px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-soft"
              data-tip={item.sharedWith.length > 0 ? `Shared with ${item.sharedWith.join(", ")}` : "Shared, nobody else has joined yet"}
            >
              shared{item.sharedWith.length > 0 ? ` · ${item.sharedWith.join(", ")}` : ""}
            </span>
          ) : null}
          {item.clashes > 0 ? <span className="text-amber">{item.clashes} to decide</span> : null}
          <span className="rounded-sm border border-line bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-soft">
            {STATUS_WORDS[item.status] ?? item.status}
          </span>
        </span>
      </Link>
      {item.kind === "application" ? (
        <DeleteApplicationButton
          id={item.key.slice(2)}
          title={item.title}
          impact={applicationDeletionImpact(item.key.slice(2))}
          action={deleteApplicationAction}
          back="/activity"
        />
      ) : null}
    </li>
  );
}

function fieldWords(fields: string[]): string {
  return fields.map((field) => field.replace(/_(md|markdown)$/, "").replace(/_/g, " ")).join(", ");
}

function sentence(entry: ActivityEntry): string {
  const who = entry.mine ? "You" : entry.member;
  const what = `“${entry.label}”`;
  const where = entry.context && entry.context !== entry.label ? ` in ${entry.context}` : "";
  const kind = KIND_WORDS[entry.table].replace(/^the /, "");
  switch (entry.action) {
    case "started":
      return `${who} started sharing “${entry.label}”`;
    case "joined":
      return `${who} joined “${entry.label}”`;
    case "added":
      return `${who} added ${kind} ${what}${where}`;
    case "deleted":
      return `${who} deleted ${kind} ${what}${where}`;
    case "resolved":
      return `${who} settled a clash on ${what}${where}: ${entry.note ?? ""}`;
    case "restored":
      return `${who} put back an earlier version of ${what}${where} (${fieldWords(entry.fields)})`;
    default: {
      if (entry.table === "application_requirements" && entry.fields.includes("status") && entry.after?.status === "done") {
        return `${who} ticked off ${what}${where}`;
      }
      return `${who} edited ${kind} ${what}${where} (${fieldWords(entry.fields)})`;
    }
  }
}

function ChangeRow({ entry, isNew, when }: { entry: ActivityEntry; isNew: boolean; when: (ms: number, withTime?: boolean) => string }) {
  return (
    <li className={cn("py-2.5 text-[12px]", isNew && "-mx-2 rounded-md bg-accent-soft px-2")}>
      <p className="leading-snug text-ink">{sentence(entry)}</p>
      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-ink-faint">
        <span>{when(entry.at, true)}{entry.restoredAt ? " · put back" : ""}</span>
        <span className="flex items-center gap-1.5">
        <form action={removeActivityEntryAction}>
          <input type="hidden" name="entry_id" value={entry.id} />
          <button
            type="submit"
            data-tip="Remove this line from the list. The item itself is not touched"
            aria-label="Remove this line"
            className="rounded border border-line bg-surface p-0.5 text-ink-faint transition-colors hover:border-danger hover:text-danger"
          >
            <X className="size-3" />
          </button>
        </form>
        {entry.canRestore ? (
          <form action={restoreChangeAction}>
            <input type="hidden" name="entry_id" value={entry.id} />
            <button
              type="submit"
              data-tip={entry.action === "resolved" ? "Bring back the version that was replaced" : "Put the earlier values back as a new edit"}
              className="flex items-center gap-1 rounded border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
            >
              <RotateCcw className="size-3" /> Restore
            </button>
          </form>
        ) : null}
        </span>
      </div>
    </li>
  );
}
