"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createApplicationForProject,
  createApplicationFromJob,
  deleteApplication,
  createApplicationFromOpportunity,
  takeSnapshot,
} from "../applications/service";
import {
  deleteAnswer,
  getAnswer,
  saveAnswer,
  ANSWER_VARIANTS,
  LANGUAGES,
  type AnswerVariant,
} from "../applications/answers";
import { getDb } from "../db";
import { getProject } from "../projects/service";
import { applicationRequirements, applications } from "../db/schema";

/** "Apply" on a job advert — creates the application and opens its checklist. */
export async function startApplicationFromJobAction(formData: FormData): Promise<void> {
  const jobId = String(formData.get("jobId") ?? "");
  const id = jobId ? createApplicationFromJob(jobId) : null;
  if (!id) return;

  revalidatePath("/apply");
  redirect(`/apply/${id}`);
}

/** "Start an application" on a funding opportunity. */
export async function startApplicationFromOpportunityAction(formData: FormData): Promise<void> {
  const opportunityId = String(formData.get("opportunityId") ?? "");
  const id = opportunityId ? createApplicationFromOpportunity(opportunityId) : null;
  if (!id) return;

  revalidatePath("/apply");
  redirect(`/apply/${id}`);
}

const REQUIREMENT_STATUSES = ["pending", "in_progress", "done", "not_applicable"] as const;

type RequirementStatusValue = (typeof REQUIREMENT_STATUSES)[number];

/** The "+ Add project" box on an Apply column: starts an application on a call for one of your projects, in that column. */
export async function addProjectApplicationAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("projectId") ?? "");
  const opportunityId = String(formData.get("opportunityId") ?? "");
  const status = String(formData.get("status") ?? "draft");
  if (!projectId || !opportunityId || !getProject(projectId)) return;
  if (!(APPLICATION_STATUSES as readonly string[]).includes(status)) return;

  createApplicationForProject({ projectId, opportunityId, status: status as (typeof APPLICATION_STATUSES)[number] });

  revalidatePath("/apply");
  revalidatePath("/activity");
  revalidatePath(`/projects/${projectId}`);
}

export async function updateRequirementAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!id) return;

  const status = String(formData.get("status") ?? "");
  const answer = formData.get("answer");

  const patch: {
    status?: RequirementStatusValue;
    answerMarkdown?: string;
  } = {};

  if ((REQUIREMENT_STATUSES as readonly string[]).includes(status)) {
    patch.status = status as RequirementStatusValue;
  }
  if (typeof answer === "string") patch.answerMarkdown = answer;
  if (Object.keys(patch).length === 0) return;

  getDb().update(applicationRequirements).set(patch).where(eq(applicationRequirements.id, id)).run();

  if (applicationId) revalidatePath(`/apply/${applicationId}`);
  revalidatePath("/apply");
}

const APPLICATION_STATUSES = [
  "draft",
  "gathering_docs",
  "ready",
  "submitted",
  "under_review",
  "awarded",
  "rejected",
  "withdrawn",
] as const;

export async function setApplicationStatusAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !(APPLICATION_STATUSES as readonly string[]).includes(status)) return;

  const now = new Date();
  const patch: {
    status: (typeof APPLICATION_STATUSES)[number];
    updatedAt: Date;
    submittedAt?: Date | null;
    decisionAt?: Date | null;
  } = { status: status as (typeof APPLICATION_STATUSES)[number], updatedAt: now };

  // Dates come from the project page's quick-amend form. When a date box is on the form,
  // its value wins (empty clears it); otherwise only "submitted" stamps today.
  const date = (name: string) => {
    const raw = formData.get(name);
    if (raw === null) return undefined;
    const text = String(raw).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T12:00:00`) : null;
  };
  const sent = date("submittedAt");
  const decided = date("decisionAt");
  if (sent !== undefined) patch.submittedAt = sent;
  else if (status === "submitted") patch.submittedAt = now;
  if (decided !== undefined) patch.decisionAt = decided;

  const before = getDb().select({ status: applications.status }).from(applications).where(eq(applications.id, id)).get();
  getDb().update(applications).set(patch).where(eq(applications.id, id)).run();

  // Marking something submitted freezes proof of exactly what went out.
  if (status === "submitted" && before?.status !== "submitted") {
    takeSnapshot(id, "Taken automatically when marked submitted");
  }

  revalidatePath(`/apply/${id}`);
  revalidatePath("/apply");
  revalidatePath("/activity");
  const projectId = String(formData.get("projectId") ?? "");
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

export async function takeSnapshotAction(formData: FormData): Promise<void> {
  const id = String(formData.get("applicationId") ?? "");
  if (!id) return;

  takeSnapshot(id, "Taken manually");
  revalidatePath(`/apply/${id}`);
}

export async function addRequirementAction(formData: FormData): Promise<void> {
  const applicationId = String(formData.get("applicationId") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const kind = String(formData.get("kind") ?? "document");
  const wordLimit = Number(formData.get("wordLimit"));
  if (!applicationId || !label) return;

  const db = getDb();
  const existing = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, applicationId))
    .all();

  db.insert(applicationRequirements)
    .values({
      id: crypto.randomUUID(),
      applicationId,
      label,
      kind: (["form_field", "document", "signature", "fee", "reference", "other"].includes(kind)
        ? kind
        : "document") as "form_field" | "document" | "signature" | "fee" | "reference" | "other",
      wordLimit: Number.isFinite(wordLimit) && wordLimit > 0 ? Math.round(wordLimit) : null,
      position: existing.length,
    })
    .run();

  revalidatePath(`/apply/${applicationId}`);
}

export async function deleteRequirementAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!id) return;

  getDb().delete(applicationRequirements).where(eq(applicationRequirements.id, id)).run();

  if (applicationId) revalidatePath(`/apply/${applicationId}`);
}

export async function saveAnswerAction(formData: FormData): Promise<void> {
  const label = String(formData.get("label") ?? "").trim();
  if (!label) return;

  const variant = String(formData.get("variant") ?? "other");
  const language = String(formData.get("language") ?? "en");
  const wordLimit = Number(formData.get("wordLimit"));

  saveAnswer({
    id: String(formData.get("id") ?? "") || undefined,
    label,
    bodyMd: String(formData.get("body") ?? ""),
    variant: (ANSWER_VARIANTS.some((entry) => entry.value === variant)
      ? variant
      : "other") as AnswerVariant,
    language: (LANGUAGES.some((entry) => entry.value === language) ? language : "en") as "en" | "ga",
    wordLimit: Number.isFinite(wordLimit) ? wordLimit : null,
  });

  revalidatePath("/apply/answers");
  revalidatePath("/apply");
}

export async function deleteAnswerAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  deleteAnswer(id);
  revalidatePath("/apply/answers");
}

/**
 * Drops a stored answer into a checklist field.
 *
 * Reusable text at fixed lengths is the whole point of the bank: a 150-word bio
 * should never be retyped.
 */
export async function insertAnswerAction(formData: FormData): Promise<void> {
  const requirementId = String(formData.get("requirementId") ?? "");
  const applicationId = String(formData.get("applicationId") ?? "");
  const answerId = String(formData.get("answerId") ?? "");
  if (!requirementId || !answerId) return;

  const answer = getAnswer(answerId);
  if (!answer) return;

  const db = getDb();
  const requirement = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.id, requirementId))
    .get();

  db.update(applicationRequirements)
    .set({
      answerMarkdown: answer.bodyMd,
      status: requirement?.status === "done" ? "done" : "in_progress",
    })
    .where(eq(applicationRequirements.id, requirementId))
    .run();

  if (applicationId) revalidatePath(`/apply/${applicationId}`);
}

export async function deleteApplicationAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const back = String(formData.get("back") ?? "/apply");
  if (id) deleteApplication(id);
  revalidatePath("/apply");
  revalidatePath("/activity");
  revalidatePath("/focus");
  redirect(back === "/activity" ? "/activity" : "/apply");
}
