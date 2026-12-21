import Link from "next/link";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Link2, X } from "lucide-react";

import { AutoFileInput } from "@/components/auto-file-input";
import { DeleteProjectButton } from "@/components/delete-project-button";
import { FilePanel } from "@/components/file-panel";
import { SharedProjectPanel } from "@/components/shared-project-panel";
import { ProjectTypeFields } from "@/components/project-type-fields";
import { cn } from "@/lib/utils";
import { formatDate } from "@/server/format";
import {
  addSubmissionAction,
  deleteProjectAction,
  deleteSubmissionAction,
  setApplicationStatusAction,
  updateSubmissionAction,
  fetchProjectFilmDetailsAction,
  importImdbCreditsAction,
  saveCastCrewAction,
  linkOpportunityAction,
  unlinkOpportunityAction,
  updateProjectAction,
} from "@/server/actions";
import { getSetting } from "@/server/settings";
import {
  PROJECT_STAGE_LABELS,
  categoryOfFormat,
  hasBudgetTarget,
} from "@/server/projects/constants";
import { applicationsForProject, notesForProject } from "@/server/queries";
import {
  getProject,
  projectDeletionImpact,
  linkedOpportunities,
  listFiles,
  submissionStats,
  submissionsForProject,
  suggestOpportunitiesForProject,
} from "@/server/projects/service";
import { APPLICATION_STATUSES, SUBMISSION_KINDS, SUBMISSION_STATUSES } from "@/server/db/schema";

/** YYYY-MM-DD for a date box, from a stored date (kept at local noon). */
function dateInput(value: Date | null | undefined): string {
  if (!value) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

const APPLICATION_STATUS_WORDS: Record<string, string> = {
  draft: "Draft",
  gathering_docs: "Gathering documents",
  ready: "Ready to send",
  submitted: "Submitted",
  under_review: "Under review",
  awarded: "Awarded",
  rejected: "Unsuccessful",
  withdrawn: "Withdrawn",
};

const labelCaps = "mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint";

export const dynamic = "force-dynamic";

const fieldClass =
  "w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none";

type Application = ReturnType<typeof applicationsForProject>[number];
type Submission = ReturnType<typeof submissionsForProject>[number];
type Entry =
  | { application: Application; submission?: never }
  | { application?: never; submission: Submission };

/** One list: applications still being written first, then sends newest first, undated last. */
function combineSends(applications: Application[], submissions: Submission[]): Entry[] {
  const unsent = (a: Application) => !a.submittedAt && ["draft", "gathering_docs", "ready"].includes(a.status);
  const rank = (entry: Entry) => {
    if (entry.application && unsent(entry.application)) return Number.MAX_SAFE_INTEGER;
    const date = entry.application ? entry.application.submittedAt : entry.submission.submittedAt;
    return date?.getTime() ?? 0;
  };
  return [
    ...applications.map((application): Entry => ({ application })),
    ...submissions.map((submission): Entry => ({ submission })),
  ].sort((a, b) => rank(b) - rank(a));
}

/** The counts above the list: recorded submissions plus applications that have gone out. */
function sendTotals(applications: Application[], stats: ReturnType<typeof submissionStats>) {
  const totals = {
    sent: stats.total,
    accepted: stats.accepted,
    rejected: stats.rejected,
    pending: stats.pending,
  };
  for (const { status, submittedAt } of applications) {
    if (status === "awarded") totals.accepted += 1;
    else if (status === "rejected") totals.rejected += 1;
    else if (status === "submitted" || status === "under_review") totals.pending += 1;
    else if (!submittedAt) continue;
    totals.sent += 1;
  }
  return totals;
}

function statusClass(status: string): string {
  return cn(
    "rounded-full border px-1.5 py-px text-[10px]",
    (status === "accepted" || status === "awarded") && "border-accent/30 bg-accent-soft text-accent-strong",
    ["sent", "submitted", "under_review"].includes(status) && "border-amber/25 bg-amber-soft text-amber",
    ["rejected", "withdrawn", "no_response", "draft", "gathering_docs", "ready"].includes(status) &&
      "border-line bg-surface-muted text-ink-faint",
  );
}

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fetched?: string; shared?: string }>;
}) {
  const fmt = getFormatPrefs();
  const { id } = await params;
  const { fetched, shared } = await searchParams;
  const project = getProject(id);
  if (!project) notFound();

  const files = listFiles("project", id);
  const linked = linkedOpportunities(id);
  const notes = notesForProject(id);
  const suggestions = suggestOpportunitiesForProject(id, 5);
  const applications = applicationsForProject(id);
  const submissions = submissionsForProject(id);
  const entries = combineSends(applications, submissions);
  const totals = sendTotals(applications, submissionStats(id));

  return (
    <div className="space-y-6">
      <Link
        href="/projects"
        className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Projects
      </Link>

      <header className="max-w-3xl space-y-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-faint">
          {project.format.replace("_", " ")} · {PROJECT_STAGE_LABELS[project.stage]}
          {project.budgetTarget && hasBudgetTarget(project.format)
            ? ` · ${fmtMoney(project.budgetTarget, fmt)}`
            : ""}
        </p>
        <h1 className="font-serif text-3xl leading-tight text-ink">{project.title}</h1>
        {project.logline ? <p className="text-sm italic text-ink-soft">{project.logline}</p> : null}
        <div className="pt-1">
          <DeleteProjectButton
            id={project.id}
            title={project.title}
            impact={projectDeletionImpact(project.id)}
            action={deleteProjectAction}
            variant="full"
          />
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Details</h2>
            <form action={updateProjectAction} className="mt-3 space-y-2">
              <input type="hidden" name="id" value={project.id} />
              <input name="title" defaultValue={project.title} className={fieldClass} />
              <ProjectTypeFields
                key={`${project.format}-${project.stage}`}
                format={project.format}
                stage={project.stage}
                budget={project.budgetTarget}
                fieldClass={fieldClass}
              />
              <input
                name="logline"
                defaultValue={project.logline ?? ""}
                placeholder="Logline"
                className={fieldClass}
              />
              <textarea
                name="synopsis"
                rows={6}
                defaultValue={project.synopsisMd ?? ""}
                placeholder="Synopsis, treatment notes, what you are still figuring out…"
                className={cn(fieldClass, "leading-relaxed")}
              />
              <button
                type="submit"
                className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
              >
                Save
              </button>
            </form>
          </section>

          {categoryOfFormat(project.format) === "screen" ? (
            <section className="card p-4">
              <h2 className="font-serif text-sm font-semibold text-ink">FilmFreeway details</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                Reads this film's public FilmFreeway page and fills its blank logline and synopsis. Text you wrote is kept.
              </p>
              <form action={fetchProjectFilmDetailsAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={project.id} />
                <input spellCheck={false} autoCorrect="off" autoCapitalize="off"
                  name="profile"
                  defaultValue={getSetting("filmfreeway.profile", "")}
                  placeholder="filmfreeway.com/YourName"
                  aria-label="Your FilmFreeway profile address"
                  className={cn(fieldClass, "min-w-48 flex-1")}
                />
                <button
                  type="submit"
                  data-tip="Reads your public FilmFreeway profile, finds this film and fills its blank logline and synopsis"
                  className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
                >
                  Fetch film details
                </button>
              </form>
              {fetched ? <p className="mt-2 text-[12px] text-ink-soft">{fetched}</p> : null}
            </section>
          ) : null}

          {categoryOfFormat(project.format) === "screen" ? (
            <section className="card p-4">
              <h2 className="font-serif text-sm font-semibold text-ink">Cast &amp; crew</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                Role and name, one per row. “Fetch film details” above adds any credits FilmFreeway lists; credits you
                already wrote are never changed. Empty rows are dropped when you save.
              </p>
              <form action={saveCastCrewAction} className="mt-3 space-y-1.5">
                <input type="hidden" name="id" value={project.id} />
                {[...project.castCrew, { role: "", name: "" }, { role: "", name: "" }].map((credit, i) => (
                  <div key={`${i}-${credit.role}-${credit.name}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
                    <input name="role" defaultValue={credit.role} placeholder="Role (Director, Lead…)" aria-label="Role" className={fieldClass} />
                    <input spellCheck={false} autoCorrect="off" name="name" defaultValue={credit.name} placeholder="Name" aria-label="Name" className={fieldClass} />
                  </div>
                ))}
                <button
                  type="submit"
                  data-tip="Saves the rows above; add more by saving, two new empty rows appear each time"
                  className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
                >
                  Save cast &amp; crew
                </button>
              </form>
              <form action={importImdbCreditsAction} encType="multipart/form-data" className="mt-4 space-y-2 border-t border-line pt-3">
                <input type="hidden" name="id" value={project.id} />
                <h3 className="text-[12.5px] font-medium text-ink">Add from IMDb</h3>
                <p className="text-[12px] leading-relaxed text-ink-soft">
                  IMDb doesn't allow automatic fetching, so the app never contacts it. On your film's IMDb page open
                  “Full cast &amp; crew”, then either save the page (File → Save Page As) and choose it here, which adds
                  it straight away, or select all, copy and paste below. Only missing credits are added.
                </p>
                <AutoFileInput name="file" accept=".html,.htm,.txt" aria-label="Saved IMDb page" className="text-[12px] text-ink-soft" />
                <textarea name="paste" rows={3} placeholder="…or paste the credits text here" className={fieldClass} />
                <button
                  type="submit"
                  data-tip="Reads the pasted text on this computer and adds credits not already listed"
                  className="rounded-md border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:border-line-strong"
                >
                  Add credits from IMDb
                </button>
              </form>
            </section>
          ) : null}

          <FilePanel ownerType="project" ownerId={project.id} files={files} heading="Scripts & documents" />

          <section className="card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-sm font-semibold text-ink">Applications &amp; submissions</h2>
              <span className="text-[11px] text-ink-faint">
                {totals.sent} sent · {totals.accepted} accepted · {totals.rejected} declined ·{" "}
                {totals.pending} awaiting
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
              Everywhere this work has gone or is going. Applications open their checklist; a submission
              is a send you record here or import, and the same work can go out many times.
            </p>

            {applications.length === 0 && submissions.length === 0 ? (
              <p className="mt-3 text-[12.5px] leading-relaxed text-ink-faint">
                Nothing yet. Record a submission below, or start an application from Research.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {entries.map((entry) =>
                  entry.application ? (
                    <li key={entry.application.id} className="py-2">
                      <Link href={`/apply/${entry.application.id}`} className="group block">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="truncate text-[12.5px] font-medium text-ink group-hover:underline">
                            {entry.application.title}
                          </span>
                          <span className="text-[10.5px] uppercase tracking-wide text-ink-faint">
                            application
                          </span>
                          <span className={statusClass(entry.application.status)}>
                            {entry.application.status.replace("_", " ")}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-ink-faint">
                          {entry.application.submittedAt
                            ? formatDate(entry.application.submittedAt)
                            : "not sent yet"}
                          {entry.application.decisionAt ? ` · decided ${formatDate(entry.application.decisionAt)}` : ""}
                          {` · checklist ${entry.application.doneCount}/${entry.application.requirementCount}`}
                        </div>
                      </Link>
                      <details className="mt-1">
                        <summary
                          data-tip="Change the status or the dates here, for example mark it awarded or unsuccessful"
                          className="cursor-pointer text-[11.5px] text-ink-soft hover:text-ink"
                        >
                          Update
                        </summary>
                        <form
                          // React resets a form after its action; keying on what is stored makes the boxes show the saved values.
                          key={`${entry.application.status}|${dateInput(entry.application.submittedAt)}|${dateInput(entry.application.decisionAt)}`}
                          action={setApplicationStatusAction}
                          className="mt-2 grid gap-2 sm:grid-cols-3"
                        >
                          <input type="hidden" name="id" value={entry.application.id} />
                          <input type="hidden" name="projectId" value={project.id} />
                          <label className="block">
                            <span className={labelCaps}>Status</span>
                            <select name="status" defaultValue={entry.application.status} className={fieldClass}>
                              {APPLICATION_STATUSES.map((status) => (
                                <option key={status} value={status}>
                                  {APPLICATION_STATUS_WORDS[status] ?? status}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block">
                            <span className={labelCaps}>Sent</span>
                            <input type="date" name="submittedAt" defaultValue={dateInput(entry.application.submittedAt)} className={fieldClass} />
                          </label>
                          <label className="block">
                            <span className={labelCaps}>Accepted / rejected on</span>
                            <input type="date" name="decisionAt" defaultValue={dateInput(entry.application.decisionAt)} className={fieldClass} />
                          </label>
                          <div className="sm:col-span-3">
                            <button
                              data-tip="Save these changes to the application"
                              type="submit"
                              className="rounded-md border border-line bg-surface px-2.5 py-1 text-[12px] text-ink-soft hover:border-line-strong hover:text-ink"
                            >
                              Save
                            </button>
                          </div>
                        </form>
                      </details>
                    </li>
                  ) : (
                    <li key={entry.submission.id} className="py-2">
                      <details className="group">
                        <summary
                          data-tip="Open to amend this submission: mark it accepted or rejected, change dates or the reply"
                          className="flex cursor-pointer list-none items-start gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="truncate text-[12.5px] font-medium text-ink group-hover:underline">
                                {entry.submission.outlet}
                              </span>
                              <span className="text-[10.5px] uppercase tracking-wide text-ink-faint">
                                {entry.submission.kind}
                              </span>
                              <span className={statusClass(entry.submission.status)}>
                                {entry.submission.status.replace("_", " ")}
                              </span>
                              {entry.submission.feeCents ? (
                                <span className="text-[10.5px] text-ink-faint">
                                  {fmtMoney(entry.submission.feeCents / 100, fmt, { decimals: true })}
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-0.5 text-[11.5px] text-ink-faint">
                              {entry.submission.submittedAt
                                ? formatDate(entry.submission.submittedAt)
                                : "date not recorded"}
                              {entry.submission.respondedAt
                                ? ` · ${entry.submission.status === "accepted" ? "accepted" : entry.submission.status === "rejected" ? "rejected" : "replied"} ${formatDate(entry.submission.respondedAt)}`
                                : ""}
                              {entry.submission.response ? ` · ${entry.submission.response}` : ""}
                            </div>
                          </div>
                        </summary>
                        <form
                          key={`${entry.submission.status}|${dateInput(entry.submission.submittedAt)}|${dateInput(entry.submission.respondedAt)}|${entry.submission.updatedAt.getTime()}`}
                          action={updateSubmissionAction}
                          className="mt-2 space-y-2"
                        >
                          <input type="hidden" name="id" value={entry.submission.id} />
                          <input type="hidden" name="projectId" value={project.id} />
                          <label className="block">
                            <span className={labelCaps}>Outlet</span>
                            <input name="outlet" required defaultValue={entry.submission.outlet} className={fieldClass} />
                          </label>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <label className="block">
                              <span className={labelCaps}>Kind</span>
                              <select name="kind" defaultValue={entry.submission.kind} className={fieldClass}>
                                {SUBMISSION_KINDS.map((kind) => (
                                  <option key={kind} value={kind}>
                                    {kind}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              <span className={labelCaps}>Status</span>
                              <select name="status" defaultValue={entry.submission.status} className={fieldClass}>
                                {SUBMISSION_STATUSES.map((status) => (
                                  <option key={status} value={status}>
                                    {status.replace("_", " ")}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="block">
                              <span className={labelCaps}>Sent</span>
                              <input type="date" name="submittedAt" defaultValue={dateInput(entry.submission.submittedAt)} className={fieldClass} />
                            </label>
                            <label className="block">
                              <span className={labelCaps}>Accepted / rejected on</span>
                              <input type="date" name="respondedAt" defaultValue={dateInput(entry.submission.respondedAt)} className={fieldClass} />
                            </label>
                            <label className="block">
                              <span className={labelCaps}>Fee ({fmt.symbol}, optional)</span>
                              <input
                                type="number"
                                name="fee"
                                min="0"
                                step="0.01"
                                defaultValue={entry.submission.feeCents ? (entry.submission.feeCents / 100).toFixed(2) : ""}
                                className={fieldClass}
                              />
                            </label>
                          </div>
                          <input name="response" defaultValue={entry.submission.response ?? ""} placeholder="Response, if any" className={fieldClass} />
                          <input spellCheck={false} autoCorrect="off" autoCapitalize="off" name="url" defaultValue={entry.submission.url ?? ""} placeholder="Link (optional)" className={fieldClass} />
                          <div className="flex items-center gap-2">
                            <button
                              data-tip="Save the changes to this submission"
                              type="submit"
                              className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink hover:bg-accent-strong"
                            >
                              Save changes
                            </button>
                            {entry.submission.url ? (
                              <a
                                href={entry.submission.url}
                                target="_blank"
                                rel="noreferrer"
                                data-tip="Open the link in your browser"
                                className="text-[12px] text-ink-soft underline underline-offset-2 hover:text-ink"
                              >
                                Open link
                              </a>
                            ) : null}
                          </div>
                        </form>
                        <form action={deleteSubmissionAction} className="mt-1">
                          <input type="hidden" name="id" value={entry.submission.id} />
                          <input type="hidden" name="projectId" value={project.id} />
                          <button
                            data-tip="Delete this submission record"
                            type="submit"
                            aria-label={`Delete submission to ${entry.submission.outlet}`}
                            className="flex items-center gap-1 text-[11.5px] text-ink-faint hover:text-danger"
                          >
                            <X className="size-3" /> Delete this record
                          </button>
                        </form>
                      </details>
                    </li>
                  ),
                )}
              </ul>
            )}

            <details className="mt-3">
              <summary className="cursor-pointer text-[12.5px] text-ink-soft hover:text-ink">
                Record a submission
              </summary>
              <form action={addSubmissionAction} className="mt-2 space-y-2">
                <input type="hidden" name="projectId" value={project.id} />
                <label className="block">
                  <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                    Outlet
                  </span>
                  <input
                    name="outlet"
                    required
                    placeholder="Magazine, press, agent, festival…"
                    className={fieldClass}
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Kind
                    </span>
                    <select name="kind" defaultValue="publication" className={fieldClass}>
                      {SUBMISSION_KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {kind}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Status
                    </span>
                    <select name="status" defaultValue="sent" className={fieldClass}>
                      {SUBMISSION_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Sent
                    </span>
                    <input type="date" name="submittedAt" className={fieldClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Accepted / rejected on
                    </span>
                    <input type="date" name="respondedAt" className={fieldClass} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
                      Fee ({fmt.symbol}, optional)
                    </span>
                    <input type="number" name="fee" min="0" step="0.01" className={fieldClass} />
                  </label>
                </div>
                <input name="response" placeholder="Response, if any" className={fieldClass} />
                <input spellCheck={false} autoCorrect="off" autoCapitalize="off" name="url" placeholder="Link (optional)" className={fieldClass} />
                <button
                  data-tip="Record where this piece was sent"
                  type="submit"
                  className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink hover:bg-accent-strong"
                >
                  Add submission
                </button>
              </form>
            </details>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-4">
            <h2 className="flex items-center gap-1.5 font-serif text-sm font-semibold text-ink">
              <Link2 className="size-3.5" /> Fits these schemes
            </h2>
            {linked.length === 0 ? (
              <p className="mt-2 text-[12px] text-ink-faint">Nothing linked yet.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {linked.map((row) => (
                  <li
                    key={row.linkId}
                    className="rounded-md border border-line bg-surface-muted px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                    <Link
                      href={`/research/opportunities/${row.opportunityId}`}
                      className="min-w-0 flex-1 truncate text-[12.5px] text-ink hover:underline"
                    >
                      {row.title}
                    </Link>
                    <span className="shrink-0 text-[11px] text-ink-faint">
                      {row.closesAt ? formatDate(row.closesAt) : row.status}
                    </span>
                    <form action={unlinkOpportunityAction}>
                      <input type="hidden" name="projectId" value={project.id} />
                      <input type="hidden" name="opportunityId" value={row.opportunityId} />
                      <button
                        data-tip="Unlink this call from the project"
                        type="submit"
                        aria-label={`Unlink ${row.title}`}
                        className="grid size-5 place-items-center rounded text-ink-faint hover:bg-danger-soft hover:text-danger"
                      >
                        <X className="size-3" />
                      </button>
                    </form>
                    </div>
                    {row.rationale ? (
                      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                        {row.fitScore ? `Fit ${row.fitScore}/5 · ` : ""}
                        {row.rationale}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {notes.length > 0 ? (
            <section className="card p-4">
              <h2 className="font-serif text-sm font-semibold text-ink">Notes</h2>
              <ul className="mt-2 space-y-2">
                {notes.map((note) => (
                  <li key={note.id} id={`note-${note.id}`} className="-mx-2 rounded-md px-2 py-1 scroll-mt-24 target:ring-2 target:ring-accent">
                    <p className="text-[12.5px] font-medium text-ink">{note.title}</p>
                    <p className="mt-0.5 whitespace-pre-line text-[11.5px] leading-relaxed text-ink-soft">
                      {note.bodyMd}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <SharedProjectPanel projectId={project.id} title={project.title} message={shared} />

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Suggestions</h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
              Based on this project&rsquo;s format and disciplines. Local rules, no model calls.
            </p>
            {suggestions.length === 0 ? (
              <p className="mt-2 text-[12px] text-ink-faint">
                Nothing obvious yet — check the Research tab.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.opportunityId} className="rounded-md border border-line p-2.5">
                    <p className="font-serif text-[12.5px] font-semibold leading-snug text-ink">
                      {suggestion.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-soft">
                      {suggestion.reasons.join(" · ")}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <form action={linkOpportunityAction}>
                        <input type="hidden" name="projectId" value={project.id} />
                        <input
                          type="hidden"
                          name="opportunityId"
                          value={suggestion.opportunityId}
                        />
                        <button
                          data-tip="Link this call to the project"
                          type="submit"
                          className="rounded-md border border-line px-2 py-0.5 text-[11.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                        >
                          Link
                        </button>
                      </form>
                      <Link
                        href={`/research/opportunities/${suggestion.opportunityId}`}
                        className="inline-flex items-center gap-1 text-[11.5px] text-ink-faint hover:text-ink"
                      >
                        Read <ArrowUpRight className="size-3" />
                      </Link>
                    </div>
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
