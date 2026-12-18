import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Trash2 } from "lucide-react";

import { OriginalPreview } from "@/components/original-preview";

import { addNoteAction, deleteNoteAction, startApplicationFromOpportunityAction } from "@/server/actions";
import { applicationForOpportunity, getOpportunity, notesForOpportunity } from "@/server/queries";
import { relativeDays } from "@/lib/utils";
import { formatDate, getFormatPrefs } from "@/server/format";
import { fmtDate } from "@/lib/locale";

export const dynamic = "force-dynamic";

export default async function OpportunityPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const fmt = getFormatPrefs();
  const opportunity = getOpportunity(id);
  if (!opportunity) notFound();

  const notes = notesForOpportunity(id);
  const existingApplication = applicationForOpportunity(id);

  const deadline = opportunity.closesAt;
  const deadlineLabel = deadline
    ? fmtDate(deadline, fmt, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Dublin",
      })
    : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/research"
          className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> Research
        </Link>
      </div>

      <header className="max-w-3xl space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">
          {opportunity.sourceName ?? "Added manually"}
          {opportunity.kind !== "scheme" ? ` · ${opportunity.kind.replace("_", " ")}` : ""}
        </p>
        <h1 className="font-serif text-3xl leading-tight text-ink">{opportunity.title}</h1>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {opportunity.disciplines.map((discipline) => (
            <span
              key={discipline}
              className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-medium text-accent-strong"
            >
              {discipline}
            </span>
          ))}
          <span className="rounded-full border border-line px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-soft">
            {opportunity.status}
          </span>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              Deadline
            </h2>
            {deadlineLabel ? (
              <>
                <p className="readout mt-1.5 text-xl text-ink">{deadlineLabel}</p>
                <p className="mt-1 text-[13px] text-ink-soft">
                  {relativeDays(deadline)} · Europe/Dublin
                  {opportunity.deadlineNote ? ` · listed as “${opportunity.deadlineNote}”` : ""}
                </p>
              </>
            ) : (
              <p className="mt-1.5 text-[13px] text-ink-soft">
                No closing date is published — this scheme is listed but not currently open.
              </p>
            )}

            {opportunity.confidence < 0.9 ? (
              <p className="mt-3 flex items-start gap-2 rounded-md border border-amber/25 bg-amber-soft px-3 py-2 text-[12px] leading-relaxed text-amber">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  This deadline was parsed with assumptions
                  {opportunity.deadlineNote ? "" : " (no time published, 5pm assumed)"}. Confirm
                  against the funder&rsquo;s page before you rely on it.
                </span>
              </p>
            ) : null}

            {opportunity.url ? (
              <OriginalPreview
                kind="opportunity"
                id={opportunity.id}
                url={opportunity.url}
                openLabel="Open the official page"
                className="mt-4"
              />
            ) : null}
          </section>

          {opportunity.summary ? (
            <section className="card p-5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
                What it is
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-ink">{opportunity.summary}</p>
            </section>
          ) : null}

          {opportunity.eligibilityMd ? (
            <section className="card p-5">
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
                Eligibility
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
                {opportunity.eligibilityMd}
              </p>
            </section>
          ) : null}

          <section className="card p-5">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              Tracking
            </h2>
            <dl className="mt-2 grid grid-cols-2 gap-y-1.5 text-[12px]">
              <dt className="text-ink-faint">First seen</dt>
              <dd className="text-right text-ink-soft">{formatDate(opportunity.firstSeenAt)}</dd>
              <dt className="text-ink-faint">Last checked</dt>
              <dd className="text-right text-ink-soft">{formatDate(opportunity.lastSeenAt)}</dd>
              <dt className="text-ink-faint">Parse confidence</dt>
              <dd className="text-right text-ink-soft">
                {Math.round(opportunity.confidence * 100)}%
              </dd>
            </dl>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Application</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
              {existingApplication
                ? "Already started — pick up where you left off."
                : "Creates a tracked application with a checklist for this scheme."}
            </p>
            {existingApplication ? (
              <Link
                href={`/apply/${existingApplication.id}`}
                className="mt-3 block rounded-md bg-accent px-3 py-1.5 text-center text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
              >
                Open application
              </Link>
            ) : (
              <form action={startApplicationFromOpportunityAction} className="mt-3">
                <input type="hidden" name="opportunityId" value={opportunity.id} />
                <button
                  data-tip="Start an application for this call, with a checklist on Apply"
                  type="submit"
                  className="w-full rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
                >
                  Start an application
                </button>
              </form>
            )}
          </section>

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Add a note</h2>
            <form action={addNoteAction} className="mt-3 space-y-2">
              <input type="hidden" name="opportunityId" value={opportunity.id} />
              <input
                name="title"
                required
                maxLength={120}
                placeholder="What you need to remember"
                className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
              />
              <textarea
                name="body"
                rows={4}
                placeholder="Eligibility notes, ideas for the application…"
                className="w-full resize-y rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] leading-relaxed text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
              >
                Save note
              </button>
            </form>
          </section>

          <section className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              Notes {notes.length > 0 ? `(${notes.length})` : ""}
            </h2>
            {notes.length === 0 ? (
              <p className="card px-4 py-6 text-center text-[12px] text-ink-faint">
                Nothing yet. Notes are searchable from the header.
              </p>
            ) : (
              <ul className="space-y-2">
                {notes.map((note) => (
                  <li key={note.id} id={`note-${note.id}`} className="card p-3.5 scroll-mt-24 target:ring-2 target:ring-accent">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-serif text-[13px] font-semibold text-ink">{note.title}</p>
                      <form action={deleteNoteAction}>
                        <input type="hidden" name="id" value={note.id} />
                        <input type="hidden" name="opportunityId" value={opportunity.id} />
                        <button
                          type="submit"
                          aria-label={`Delete note ${note.title}`}
                          className="grid size-6 place-items-center rounded text-ink-faint transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </form>
                    </div>
                    {note.bodyMd ? (
                      <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-soft">
                        {note.bodyMd}
                      </p>
                    ) : null}
                    <p className="mt-2 text-[10px] uppercase tracking-wide text-ink-faint">
                      {formatDate(note.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
