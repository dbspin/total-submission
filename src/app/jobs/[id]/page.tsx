import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Star, Trash2 } from "lucide-react";

import { OriginalPreview } from "@/components/original-preview";

import { addJobNoteAction, deleteJobNoteAction, startApplicationFromJobAction, toggleJobStarAction } from "@/server/actions";
import { cn } from "@/lib/utils";
import { formatDate } from "@/server/format";
import { applicationForJob, getJob, notesForJob } from "@/server/queries";

export const dynamic = "force-dynamic";

const COUNTRY_LABELS: Record<string, string> = {
  IE: "Ireland",
  GB: "UK",
  DE: "Germany",
  GE: "Georgia",
  REMOTE: "Remote",
  OTHER: "Elsewhere",
};

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = getJob(id);
  if (!job) notFound();

  const notes = notesForJob(id);
  const existingApplication = applicationForJob(id);

  return (
    <div className="space-y-6">
      <Link
        href="/jobs"
        className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Jobs
      </Link>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <header className="space-y-2">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">
              {job.sourceName ?? "Job board"}
              {job.categoryKey ? ` · ${job.categoryKey.replace("_", " ")}` : ""}
            </p>
            <h1 className="font-serif text-3xl leading-tight text-ink">{job.title}</h1>
            <p className="text-sm text-ink-soft">
              {[job.employer, job.city ?? job.region, COUNTRY_LABELS[job.country]]
                .filter(Boolean)
                .join(" · ")}
              {job.remote ? " · remote" : ""}
            </p>
          </header>

          <section className="card flex items-start justify-between gap-4 p-4">
            <div>
              <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
                Score {job.matchScore}
              </h2>
              <ul className="mt-2 space-y-1">
                {(job.matchReasons.length > 0 ? job.matchReasons : ["Not scored yet."]).map(
                  (reason) => (
                    <li key={reason} className="text-[13px] leading-relaxed text-ink-soft">
                      · {reason}
                    </li>
                  ),
                )}
              </ul>
            </div>
            <form action={toggleJobStarAction}>
              <input type="hidden" name="id" value={job.id} />
              <button
                data-tip={job.starred ? "Unstar this role" : "Keep this role at hand; starred roles aren't cleared out"}
                type="submit"
                aria-pressed={job.starred}
                className={cn(
                  "flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12.5px] transition-colors",
                  job.starred
                    ? "border-amber/30 bg-amber-soft text-amber"
                    : "border-line text-ink-soft hover:border-line-strong hover:text-ink",
                )}
              >
                <Star className={cn("size-3.5", job.starred && "fill-current")} />
                {job.starred ? "Starred" : "Star"}
              </button>
            </form>

            {existingApplication ? (
              <Link
                data-tip="This role already has an application: open its checklist"
                href={`/apply/${existingApplication.id}`}
                className="flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
              >
                Open application
              </Link>
            ) : (
              <form action={startApplicationFromJobAction}>
                <input type="hidden" name="jobId" value={job.id} />
                <button
                  data-tip="Start an application for this role, with a checklist on Apply"
                  type="submit"
                  className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
                >
                  Apply to this job
                </button>
              </form>
            )}
          </section>

          <section className="card p-5">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              The advert
            </h2>
            {job.descriptionMd ? (
              <p className="mt-2 whitespace-pre-line text-[13.5px] leading-relaxed text-ink">
                {job.descriptionMd}
              </p>
            ) : (
              <p className="mt-2 text-[13px] text-ink-soft">
                This board doesn&rsquo;t publish the advert text in its feed, so the app reads it
                from the original page.
              </p>
            )}
            {job.url ? (
              <OriginalPreview
                kind="job"
                id={job.id}
                url={job.url}
                defaultOpen={!job.descriptionMd}
                className="mt-4"
              />
            ) : null}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Details</h2>
            <dl className="mt-3 grid grid-cols-2 gap-y-2 text-[12px]">
              <dt className="text-ink-faint">Salary</dt>
              <dd className="text-right text-ink-soft">{job.salaryText ?? "not stated"}</dd>
              <dt className="text-ink-faint">Contract</dt>
              <dd className="text-right text-ink-soft">{job.contractType.replace("_", " ")}</dd>
              <dt className="text-ink-faint">Level</dt>
              <dd className="text-right text-ink-soft">{job.seniority}</dd>
              <dt className="text-ink-faint">Posted</dt>
              <dd className="text-right text-ink-soft">{formatDate(job.postedAt)}</dd>
              <dt className="text-ink-faint">Closes</dt>
              <dd className="text-right text-ink-soft">{formatDate(job.expiresAt)}</dd>
              <dt className="text-ink-faint">First seen</dt>
              <dd className="text-right text-ink-soft">{formatDate(job.firstSeenAt)}</dd>
            </dl>
            {job.alsoSeenOn.length > 0 ? (
              <p className="mt-3 border-t border-line pt-2 text-[11.5px] leading-relaxed text-ink-faint">
                Also listed on {job.alsoSeenOn.length} other board
                {job.alsoSeenOn.length === 1 ? "" : "s"}.
              </p>
            ) : null}
          </section>

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Add a note</h2>
            <form action={addJobNoteAction} className="mt-3 space-y-2">
              <input type="hidden" name="jobId" value={job.id} />
              <input
                name="title"
                required
                maxLength={120}
                placeholder="Why it fits, who to email"
                className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none"
              />
              <textarea
                name="body"
                rows={3}
                placeholder="Draft cover-letter angle, contact, deadline…"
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
              <p className="card px-4 py-6 text-center text-[12px] text-ink-faint">Nothing yet.</p>
            ) : (
              <ul className="space-y-2">
                {notes.map((note) => (
                  <li key={note.id} id={`note-${note.id}`} className="card p-3.5 scroll-mt-24 target:ring-2 target:ring-accent">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-serif text-[13px] font-semibold text-ink">{note.title}</p>
                      <form action={deleteJobNoteAction}>
                        <input type="hidden" name="id" value={note.id} />
                        <input type="hidden" name="jobId" value={job.id} />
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
