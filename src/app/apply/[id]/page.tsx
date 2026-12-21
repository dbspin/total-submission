import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Camera, Trash2 } from "lucide-react";

import { CheckHelp, DraftHelp } from "@/components/ai-apply";
import { AnswerField } from "@/components/answer-field";
import { FilePanel } from "@/components/file-panel";
import { DeleteApplicationButton } from "@/components/delete-application-button";
import { SharedProjectPanel } from "@/components/shared-project-panel";
import { OriginalPreview } from "@/components/original-preview";
import { cn } from "@/lib/utils";
import { formatDate } from "@/server/format";
import {
  deleteApplicationAction,
  deleteRequirementAction,
  insertAnswerAction,
  setApplicationStatusAction,
  takeSnapshotAction,
  updateRequirementAction,
} from "@/server/actions";
import { listAnswers } from "@/server/applications/answers";
import { applicationDeletionImpact } from "@/server/applications/service";
import { aiReady } from "@/server/llm/client";
import { getApplication } from "@/server/queries";
import { BANK_OWNER_ID, listFiles } from "@/server/projects/service";

export const dynamic = "force-dynamic";

/** YYYY-MM-DD for a date box, from a stored date (kept at local noon). */
function dateInput(value: Date | null | undefined): string {
  if (!value) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "gathering_docs", label: "Gathering documents" },
  { value: "ready", label: "Ready to send" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under review" },
  { value: "awarded", label: "Awarded" },
  { value: "rejected", label: "Unsuccessful" },
  { value: "withdrawn", label: "Withdrawn" },
];

const REQUIREMENT_STATUSES = [
  { value: "pending", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "not_applicable", label: "Not needed" },
];

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ shared?: string }>;
}) {
  const { id } = await params;
  const { shared } = await searchParams;
  const detail = getApplication(id);
  if (!detail) notFound();

  const { application, requirements, snapshots, job, opportunity } = detail;
  const attached = listFiles("application", id);
  const bankFiles = listFiles("bank", BANK_OWNER_ID);
  const answers = listAnswers();
  const ai = aiReady();
  const done = requirements.filter((row) => row.status === "done").length;
  const isJob = application.subjectKind === "job";

  return (
    <div className="space-y-6">
      <Link
        href="/apply"
        className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Apply
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide",
                isJob
                  ? "border-accent/30 bg-accent-soft text-accent-strong"
                  : "border-amber/25 bg-amber-soft text-amber",
              )}
            >
              {isJob ? "Job" : "Funding"}
            </span>
            {application.templateKey ? (
              <span className="text-[11px] text-ink-faint">
                checklist from {application.templateKey}
              </span>
            ) : null}
          </div>
          <h1 className="font-serif text-3xl leading-tight text-ink">{application.title}</h1>
          <p className="text-sm text-ink-soft">
            {application.organisation ?? "—"}
            {application.submittedAt ? ` · submitted ${formatDate(application.submittedAt)}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[12.5px]">
            {job ? (
              <Link href={`/jobs/${job.id}`} className="text-accent-ink hover:underline">
                Advert: {job.title}
              </Link>
            ) : null}
            {opportunity ? (
              <Link
                href={`/research/opportunities/${opportunity.id}`}
                className="text-accent-ink hover:underline"
              >
                Scheme: {opportunity.title}
              </Link>
            ) : null}
          </div>
          <div className="pt-1">
            <DeleteApplicationButton
              id={application.id}
              title={application.title}
              impact={applicationDeletionImpact(application.id)}
              action={deleteApplicationAction}
              variant="full"
            />
          </div>
          {application.sourceUrl ? (
            <OriginalPreview
              kind="application"
              id={application.id}
              url={application.sourceUrl}
              className="pt-1"
            />
          ) : null}
        </div>

        <form action={setApplicationStatusAction} className="flex items-end gap-2">
          <input type="hidden" name="id" value={application.id} />
          <label className="block">
            <span className="mb-1 block text-[10px] uppercase tracking-wide text-ink-faint">
              Status
            </span>
            <select
              name="status"
              defaultValue={application.status}
              className="rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10px] uppercase tracking-wide text-ink-faint">
              Decision date
            </span>
            <input
              type="date"
              name="decisionAt"
              defaultValue={dateInput(application.decisionAt)}
              data-tip="When you heard back, for an award or a rejection. Leave empty if unknown"
              className="rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none"
            />
          </label>
          <button
            data-tip="Save the new status. Choosing submitted keeps a snapshot of what went out"
            type="submit"
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[12.5px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            Update
          </button>
        </form>
      </header>

      <div className="card flex items-center gap-4 px-4 py-3">
        <div className="meter flex-1">
          <div
            className="meter-fill bg-accent transition-all"
            style={{ width: `${requirements.length === 0 ? 0 : (done / requirements.length) * 100}%` }}
          />
        </div>
        <span className="readout shrink-0 text-[12px] text-ink-soft">
          {done} of {requirements.length} done
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-2">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
            Checklist
          </h2>
          <ul className="space-y-2">
            {requirements.map((requirement) => (
              <li key={requirement.id} id={`requirement-${requirement.id}`} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-serif text-[14px] font-semibold text-ink">
                      {requirement.label}
                    </p>
                    <p className="mt-0.5 text-[11px] uppercase tracking-wide text-ink-faint">
                      {requirement.kind.replace("_", " ")}
                      {requirement.wordLimit ? ` · ${requirement.wordLimit} words max` : ""}
                    </p>
                    {requirement.notes ? (
                      <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
                        {requirement.notes}
                      </p>
                    ) : null}
                  </div>
                  <form action={deleteRequirementAction}>
                    <input type="hidden" name="id" value={requirement.id} />
                    <input type="hidden" name="applicationId" value={application.id} />
                    <button
                      data-tip="Remove this item from the checklist"
                      type="submit"
                      aria-label={`Remove ${requirement.label}`}
                      className="grid size-6 place-items-center rounded text-ink-faint transition-colors hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </form>
                </div>

                <form action={updateRequirementAction} className="mt-3 space-y-2">
                  <input type="hidden" name="id" value={requirement.id} />
                  <input type="hidden" name="applicationId" value={application.id} />

                  {requirement.kind === "form_field" || requirement.answerMarkdown ? (
                    <AnswerField
                      // Remount when the saved text changes (Insert, sync).
                      key={requirement.answerMarkdown ?? ""}
                      name="answer"
                      defaultValue={requirement.answerMarkdown ?? ""}
                      wordLimit={requirement.wordLimit}
                      placeholder="Draft the answer here — the count updates as you type."
                    />
                  ) : null}

                  <div className="flex items-center gap-2">
                    <select
                      name="status"
                      defaultValue={requirement.status}
                      className="rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink focus:border-line-strong focus:outline-none"
                    >
                      {REQUIREMENT_STATUSES.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
                    >
                      Save
                    </button>
                  </div>
                </form>

                {ai && (requirement.kind === "form_field" || requirement.answerMarkdown) ? (
                  <DraftHelp
                    to={ai}
                    applicationId={application.id}
                    requirementId={requirement.id}
                    answers={answers.map(({ id, label, words }) => ({ id, label, words }))}
                  />
                ) : null}

                {answers.length > 0 ? (
                  <form
                    action={insertAnswerAction}
                    className="mt-2 flex items-center gap-1.5 border-t border-line pt-2"
                  >
                    <input type="hidden" name="requirementId" value={requirement.id} />
                    <input type="hidden" name="applicationId" value={application.id} />
                    <select
                      name="answerId"
                      defaultValue={answers[0]?.id}
                      aria-label={`Insert a stored answer into ${requirement.label}`}
                      className="min-w-0 flex-1 rounded border border-line bg-surface px-1.5 py-1 text-[11.5px] text-ink-soft focus:border-line-strong focus:outline-none"
                    >
                      {answers.map((answer) => (
                        <option key={answer.id} value={answer.id}>
                          {answer.label} ({answer.words} words)
                        </option>
                      ))}
                    </select>
                    <button
                      data-tip="Put the chosen stored answer into this item"
                      type="submit"
                      className="rounded border border-line px-1.5 py-1 text-[11px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                    >
                      Insert
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <aside className="space-y-4">
          {ai ? <CheckHelp to={ai} applicationId={application.id} /> : null}

          <SharedProjectPanel projectId={application.id} title={application.title} message={shared} kind="application" />

          <section className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-sm font-semibold text-ink">Snapshots</h2>
              <div className="flex items-center gap-1.5">
                <a
                  data-tip="Download this application's answers and files as one .zip"
                  href={`/api/applications/${application.id}/pack`}
                  className="rounded-md border border-line px-2 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                >
                  Pack
                </a>
                <form action={takeSnapshotAction}>
                  <input type="hidden" name="applicationId" value={application.id} />
                  <button
                    data-tip="Keep a copy of the answers and files exactly as they are now"
                    type="submit"
                    className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[12px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
                  >
                    <Camera className="size-3.5" /> Take
                  </button>
                </form>
              </div>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
              A snapshot records the answers, files and checklist state with a SHA-256 hash. Taken
              automatically when you mark it submitted.
            </p>
            {snapshots.length === 0 ? (
              <p className="mt-3 text-[12px] text-ink-faint">None yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {snapshots.map((snapshot) => (
                  <li key={snapshot.id} className="rounded-md border border-line bg-surface-muted p-2.5">
                    <p className="font-mono text-[10.5px] text-ink-soft">
                      {snapshot.packSha256.slice(0, 16)}…
                    </p>
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {formatDate(snapshot.takenAt)}
                      {snapshot.notes ? ` · ${snapshot.notes}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <FilePanel
            ownerType="application"
            ownerId={application.id}
            files={attached}
            bankFiles={bankFiles}
            heading="Attached files"
          />

          <section className="card p-4">
            <h2 className="font-serif text-sm font-semibold text-ink">Notes</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-soft">
              Keep the practical things here — login details for the portal, the contact who answers
              questions, what you decided not to include.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
