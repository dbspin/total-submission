import Link from "next/link";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Link2, X } from "lucide-react";

import { DeleteProjectButton } from "@/components/delete-project-button";
import { FilePanel } from "@/components/file-panel";
import { cn } from "@/lib/utils";
import { formatDate } from "@/server/format";
import {
  addSubmissionAction,
  deleteProjectAction,
  deleteSubmissionAction,
  fetchProjectFilmDetailsAction,
  importImdbCreditsAction,
  saveCastCrewAction,
  linkOpportunityAction,
  unlinkOpportunityAction,
  updateProjectAction,
} from "@/server/actions";
import { getSetting } from "@/server/settings";
import { categoryOfFormat } from "@/server/projects/constants";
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
import { SUBMISSION_KINDS, SUBMISSION_STATUSES } from "@/server/db/schema";

export const dynamic = "force-dynamic";

const STAGES = [
  "idea",
  "development",
  "drafting",
  "draft_complete",
  "revisions",
  "financing",
  "production",
  "post",
  "final_delivery",
  "submitted",
  "published",
  "dormant",
];

const FORMATS = [
  "feature",
  "short",
  "documentary",
  "tv_drama",
  "tv_unscripted",
  "animation",
  "screenplay",
  "novel",
  "short_stories",
  "poetry_collection",
  "nonfiction_book",
  "play",
  "radio",
  "poem",
  "experimental",
  "other",
];

const fieldClass =
  "w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fetched?: string }>;
}) {
  const fmt = getFormatPrefs();
  const { id } = await params;
  const { fetched } = await searchParams;
  const project = getProject(id);
  if (!project) notFound();

  const files = listFiles("project", id);
  const linked = linkedOpportunities(id);
  const notes = notesForProject(id);
  const suggestions = suggestOpportunitiesForProject(id, 5);
  const applications = applicationsForProject(id);
  const submissions = submissionsForProject(id);
  const stats = submissionStats(id);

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
          {project.format.replace("_", " ")} · {project.stage.replace("_", " ")}
          {project.budgetTarget ? ` · ${fmtMoney(project.budgetTarget, fmt)}` : ""}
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
              <div className="grid gap-2 sm:grid-cols-3">
                <select name="format" defaultValue={project.format} className={fieldClass}>
                  {FORMATS.map((format) => (
                    <option key={format} value={format}>
                      {format.replace("_", " ")}
                    </option>
                  ))}
                </select>
                <select name="stage" defaultValue={project.stage} className={fieldClass}>
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage === "final_delivery" ? "final delivery" : stage.replace("_", " ")}
                    </option>
                  ))}
                </select>
                <input
                  name="budget"
                  type="number"
                  min="0"
                  step="500"
                  defaultValue={project.budgetTarget ?? ""}
                  placeholder="Budget target"
                  className={fieldClass}
                />
              </div>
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

          {categoryOfFormat(project.format) === "film" ? (
            <section className="card p-4">
              <h2 className="font-serif text-sm font-semibold text-ink">FilmFreeway details</h2>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                Reads this film's public FilmFreeway page and fills its blank logline and synopsis. Text you wrote is kept.
              </p>
              <form action={fetchProjectFilmDetailsAction} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={project.id} />
                <input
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

          {categoryOfFormat(project.format) === "film" ? (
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
                    <input name="name" defaultValue={credit.name} placeholder="Name" aria-label="Name" className={fieldClass} />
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
                  “Full cast &amp; crew”, then either save the page (File → Save Page As) and choose it here, or select
                  all, copy and paste below. Only missing credits are added.
                </p>
                <input type="file" name="file" accept=".html,.htm,.txt" aria-label="Saved IMDb page" className="text-[12px] text-ink-soft" />
                <textarea name="paste" rows={3} placeholder="…or paste the credits text here" className={fieldClass} />
                <button
                  type="submit"
                  data-tip="Reads the saved page or pasted text on this computer and adds credits not already listed"
                  className="rounded-md border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-ink hover:border-line-strong"
                >
                  Add credits from IMDb
                </button>
              </form>
            </section>
          ) : null}

          <FilePanel ownerType="project" ownerId={project.id} files={files} heading="Scripts & documents" />

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Applications</h2>
            {applications.length === 0 ? (
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
                None yet. Link a scheme on the right, then start an application from Research.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {applications.map((application) => (
                  <li key={application.id}>
                    <Link
                      href={`/apply/${application.id}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-muted px-2.5 py-1.5 text-[12.5px] text-ink hover:border-line-strong"
                    >
                      <span className="truncate">{application.title}</span>
                      <span className="shrink-0 text-[11px] text-ink-faint">
                        {application.status.replace("_", " ")} · {application.doneCount}/
                        {application.requirementCount}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-sm font-semibold text-ink">Submissions</h2>
              <span className="text-[11px] text-ink-faint">
                {stats.total} sent · {stats.accepted} accepted · {stats.rejected} declined ·{" "}
                {stats.pending} awaiting
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
              A work goes out many times — different magazines, agents, festivals. Each send is its
              own row; nothing here is limited to one per round.
            </p>

            {submissions.length === 0 ? (
              <p className="mt-3 text-[12.5px] text-ink-faint">No submissions recorded yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {submissions.map((row) => (
                  <li key={row.id} className="flex items-start gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="truncate text-[12.5px] font-medium text-ink">
                          {row.outlet}
                        </span>
                        <span className="text-[10.5px] uppercase tracking-wide text-ink-faint">
                          {row.kind}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-1.5 py-px text-[10px]",
                            row.status === "accepted" && "border-accent/30 bg-accent-soft text-accent-strong",
                            row.status === "sent" && "border-amber/25 bg-amber-soft text-amber",
                            (row.status === "rejected" ||
                              row.status === "withdrawn" ||
                              row.status === "no_response") &&
                              "border-line bg-surface-muted text-ink-faint",
                          )}
                        >
                          {row.status.replace("_", " ")}
                        </span>
                        {row.feeCents ? (
                          <span className="text-[10.5px] text-ink-faint">
                            {fmtMoney(row.feeCents / 100, fmt, { decimals: true })}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-ink-faint">
                        {row.submittedAt ? formatDate(row.submittedAt) : "date not recorded"}
                        {row.respondedAt ? ` · replied ${formatDate(row.respondedAt)}` : ""}
                        {row.response ? ` · ${row.response}` : ""}
                      </div>
                    </div>
                    <form action={deleteSubmissionAction}>
                      <input type="hidden" name="id" value={row.id} />
                      <input type="hidden" name="projectId" value={project.id} />
                      <button
                        data-tip="Delete this submission record"
                        type="submit"
                        aria-label={`Delete submission to ${row.outlet}`}
                        className="grid size-5 place-items-center rounded text-ink-faint hover:bg-danger-soft hover:text-danger"
                      >
                        <X className="size-3" />
                      </button>
                    </form>
                  </li>
                ))}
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
                      Fee ({fmt.symbol}, optional)
                    </span>
                    <input type="number" name="fee" min="0" step="0.01" className={fieldClass} />
                  </label>
                </div>
                <input name="response" placeholder="Response, if any" className={fieldClass} />
                <input name="url" placeholder="Link (optional)" className={fieldClass} />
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
