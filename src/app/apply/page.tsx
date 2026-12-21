import Link from "next/link";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { ArrowUpRight } from "lucide-react";

import { cn } from "@/lib/utils";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { addProjectApplicationAction, deleteApplicationAction, setApplicationStatusAction } from "@/server/actions";
import { listProjects } from "@/server/projects/service";
import { applicationDeletionImpact } from "@/server/applications/service";
import { EVERYTHING } from "@/server/profile";
import { applicationAnalytics, listApplications, listOpportunities, type ApplicationRow } from "@/server/queries";

export const dynamic = "force-dynamic";

const COLUMNS = [
  { key: "draft", label: "Draft", led: "bg-line", statuses: ["draft"] },
  { key: "gathering_docs", label: "Gathering docs", led: "bg-sun", statuses: ["gathering_docs"] },
  { key: "ready", label: "Ready", led: "bg-cobalt", statuses: ["ready"] },
  { key: "submitted", label: "Submitted", led: "bg-accent", statuses: ["submitted", "under_review"] },
  { key: "decided", label: "Decided", led: "bg-mint", statuses: ["awarded", "rejected", "withdrawn"] },
];

const MOVE_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "gathering_docs", label: "Gathering docs" },
  { value: "ready", label: "Ready" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "awarded", label: "Awarded" },
  { value: "rejected", label: "Unsuccessful" },
  { value: "withdrawn", label: "Withdrawn" },
];

export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const fmt = getFormatPrefs();
  const q = (await searchParams).q?.trim() ?? "";
  const needle = q.toLowerCase();
  const allApplications = listApplications();
  const applications = needle
    ? allApplications.filter((application) =>
        `${application.title} ${application.organisation ?? ""}`.toLowerCase().includes(needle),
      )
    : allApplications;
  const analytics = applicationAnalytics();
  const projects = listProjects();
  // Every application belongs to a call or a job, so the box asks for a call as well as a project.
  const callOptions = listOpportunities({ status: "open", limit: 300, scope: EVERYTHING });
  const projectTitle = new Map(projects.map((project) => [project.id, project.title]));
  const byStatuses = (statuses: string[]) =>
    applications.filter((application) => statuses.includes(application.status));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="apply" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Apply</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">In flight</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {applications.length === 0
              ? "Applications started from Jobs or Research land here with a checklist already filled in."
              : `${applications.length} ${q ? "matching " : ""}applications tracked. Marking one submitted takes a snapshot of exactly what went out.`}
          </p>
        </div>
        <Link
          data-tip="Your stored bios, statements and descriptions, ready to reuse"
          href="/apply/answers"
          className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
        >
          Answer bank
        </Link>
      </header>

      {applications.length === 0 ? (
        <div className="card px-6 py-8 text-center">
          <p className="font-serif text-lg text-ink">{q ? `Nothing matches “${q}”` : "No applications yet"}</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
            Open a role in <span className="font-medium text-ink">Jobs</span> and press Apply, or
            start one from a scheme in Research, or use <span className="font-medium text-ink">+ Add project</span> on a box below.
          </p>
        </div>
      ) : null}

      {q && applications.length === 0 ? null : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {COLUMNS.map((column) => {
            const cards = byStatuses(column.statuses);
            return (
              <section key={column.key} className="card flex min-h-44 flex-col p-3">
                <div className="flex items-center justify-between border-b border-line pb-2">
                  <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink">
                    <span aria-hidden className={`led ${column.led}`} />
                    {column.label}
                  </h2>
                  <span className="readout grid min-w-6 place-items-center rounded-sm bg-ink px-1 text-[11px] leading-5 text-paper">
                    {cards.length}
                  </span>
                </div>

                <details className="mt-2">
                  <summary
                    data-tip={`Add one of your projects, on a call from Research, to ${column.label}`}
                    className="cursor-pointer text-[11.5px] text-ink-soft hover:text-ink"
                  >
                    + Add project
                  </summary>
                  {projects.length === 0 || callOptions.length === 0 ? (
                    <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
                      {projects.length === 0 ? "Add a project in " : "Find a call in "}
                      <Link href={projects.length === 0 ? "/projects" : "/research"} className="underline underline-offset-2">
                        {projects.length === 0 ? "Projects" : "Research"}
                      </Link>{" "}
                      first.
                    </p>
                  ) : (
                    <form action={addProjectApplicationAction} className="mt-2 space-y-1.5">
                      <input type="hidden" name="status" value={column.statuses[0]} />
                      <select
                        name="projectId"
                        required
                        aria-label={`Project to add to ${column.label}`}
                        className="w-full rounded border border-line bg-surface px-1.5 py-1 text-[11.5px] text-ink focus:border-line-strong focus:outline-none"
                      >
                        {projects.map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.title}
                          </option>
                        ))}
                      </select>
                      <select
                        name="opportunityId"
                        required
                        aria-label={`Scheme or call for ${column.label}`}
                        className="w-full rounded border border-line bg-surface px-1.5 py-1 text-[11.5px] text-ink focus:border-line-strong focus:outline-none"
                      >
                        {callOptions.map((call) => (
                          <option key={call.id} value={call.id}>
                            {call.title}
                          </option>
                        ))}
                      </select>
                      <button
                        data-tip={`Start an application for this project in ${column.label}`}
                        type="submit"
                        className="rounded border border-line bg-surface px-2 py-0.5 text-[11.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                      >
                        Add
                      </button>
                    </form>
                  )}
                </details>

                <ul className="mt-2 space-y-2">
                  {cards.map((application) => (
                    <li key={application.id}>
                      <ApplicationCard application={application} project={application.projectId ? projectTitle.get(application.projectId) ?? null : null} />
                    </li>
                  ))}
                </ul>

                {cards.length === 0 ? (
                  <div className="mt-2 flex-1 rounded-md border border-dashed border-line" />
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      <section className="card p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-serif text-sm font-semibold text-ink">Outcomes</h2>
          <span className="text-[11px] text-ink-faint">
            {analytics.decided === 0
              ? "Nothing decided yet — this fills in as results land"
              : `${analytics.awarded} of ${analytics.decided} decided`}
          </span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Figure label="Applications" value={String(analytics.total)} />
          <Figure
            label="Success rate"
            value={
              analytics.successRate === null ? "—" : `${Math.round(analytics.successRate * 100)}%`
            }
          />
          <Figure
            label="Requested"
            value={
              analytics.requestedTotal > 0
                ? fmtMoney(analytics.requestedTotal, fmt)
                : "—"
            }
          />
          <Figure
            label="Awarded"
            value={
              analytics.awardedTotal > 0
                ? fmtMoney(analytics.awardedTotal, fmt)
                : "—"
            }
          />
        </div>

        {analytics.byOrganisation.length > 0 ? (
          <ul className="mt-4 divide-y divide-line border-t border-line">
            {analytics.byOrganisation.map((row) => (
              <li
                key={row.organisation}
                className="flex items-center justify-between gap-3 py-1.5 text-[12.5px]"
              >
                <span className="min-w-0 flex-1 truncate text-ink">{row.organisation}</span>
                <span className="shrink-0 text-[11.5px] text-ink-faint">
                  {row.applied} applied · {row.won} won
                  {row.awarded > 0 ? ` · ${fmtMoney(row.awarded, fmt)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-ink bg-night px-3 py-2.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.6)]">
      <p className="text-[10px] uppercase tracking-wide text-white/55">{label}</p>
      <p className="readout mt-1 text-2xl leading-none text-accent">{value}</p>
    </div>
  );
}

function ApplicationCard({ application, project }: { application: ApplicationRow; project: string | null }) {
  return (
    <div className="rounded-md border border-line bg-surface-muted p-2.5">
      <Link href={`/apply/${application.id}`} className="block">
        <span
          className={cn(
            "inline-block rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide",
            application.subjectKind === "job"
              ? "border-accent/30 bg-accent-soft text-accent-strong"
              : "border-amber/25 bg-amber-soft text-amber",
          )}
        >
          {application.subjectKind === "job" ? "Job" : "Funding"}
        </span>
        <span className="mt-1 block font-serif text-[12.5px] font-semibold leading-snug text-ink">
          {application.title}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-ink-soft">
          {application.organisation ?? "—"}
        </span>
        {project ? <span className="mt-0.5 block truncate text-[10.5px] text-ink-soft">Project: {project}</span> : null}
        <span className="mt-1 block text-[10.5px] text-ink-faint">
          {application.doneCount}/{application.requirementCount} done
        </span>
        {application.missingDocs > 0 ? (
          <span className="mt-0.5 block text-[10.5px] text-amber">
            {application.missingDocs} document{application.missingDocs === 1 ? "" : "s"} missing
          </span>
        ) : null}
      </Link>

      <div className="mt-2 flex items-center gap-1">
      <form action={setApplicationStatusAction} className="flex min-w-0 flex-1 items-center gap-1">
        <input type="hidden" name="id" value={application.id} />
        <select
          name="status"
          defaultValue={application.status}
          aria-label={`Status for ${application.title}`}
          className="min-w-0 flex-1 rounded border border-line bg-surface px-1 py-0.5 text-[10.5px] text-ink-soft focus:border-line-strong focus:outline-none"
        >
          {MOVE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          data-tip="Move this application to the status you picked"
          type="submit"
          className="rounded border border-line px-1.5 py-0.5 text-[10.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
        >
          Move
        </button>
      </form>
      <DeleteApplicationButton
        id={application.id}
        title={application.title}
        impact={applicationDeletionImpact(application.id)}
        action={deleteApplicationAction}
      />
      </div>
    </div>
  );
}
