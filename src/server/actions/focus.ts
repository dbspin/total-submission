"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createApplicationFromJob, createApplicationFromOpportunity } from "../applications/service";
import { applicationForOpportunity } from "../queries";
import {
  addDeadlineForSource,
  completeRequirement,
  dismiss,
  logFocus,
  markSent,
  setFocusKinds,
  setNudgeTime,
  snooze,
} from "../focus/service";
import { getDb } from "../db";
import { events, FOCUS_SUBJECT_TYPES, type FocusSubjectType } from "../db/schema";

function focusSubject(formData: FormData): { type: FocusSubjectType; id: string } | null {
  const type = String(formData.get("subjectType") ?? "");
  const id = String(formData.get("subjectId") ?? "");
  if (!id || !(FOCUS_SUBJECT_TYPES as readonly string[]).includes(type)) return null;
  return { type: type as FocusSubjectType, id };
}

function revalidateFocus(): void {
  revalidatePath("/focus");
  revalidatePath("/apply");
  revalidatePath("/research");
}

/** "Start it" on an open call: creates the application and keeps Focus on it. */
export async function focusStartAction(formData: FormData): Promise<void> {
  const opportunityId = String(formData.get("subjectId") ?? "");
  if (!opportunityId) return;
  const existing = applicationForOpportunity(opportunityId);
  const id = existing?.id ?? createApplicationFromOpportunity(opportunityId);
  if (!id) return;
  logFocus({ subjectType: "opportunity", subjectId: opportunityId, action: "done", label: "Started" });
  revalidateFocus();
  redirect(`/focus?item=application:${id}`);
}

/** "Yes, start the application" on a starred job. */
export async function focusStartJobAction(formData: FormData): Promise<void> {
  const jobId = String(formData.get("subjectId") ?? "");
  if (!jobId) return;
  const id = createApplicationFromJob(jobId);
  if (!id) return;
  logFocus({ subjectType: "job", subjectId: jobId, action: "done", label: "Started" });
  revalidateFocus();
  revalidatePath("/jobs");
  redirect(`/focus?item=application:${id}`);
}

/** A starred event is sorted: log it and take the star off so it stops coming back. */
export async function focusEventPlannedAction(formData: FormData): Promise<void> {
  const eventId = String(formData.get("subjectId") ?? "");
  if (!eventId) return;
  getDb().update(events).set({ starred: false, updatedAt: new Date() }).where(eq(events.id, eventId)).run();
  logFocus({ subjectType: "event", subjectId: eventId, action: "done", label: "Planned" });
  revalidateFocus();
  revalidatePath("/events");
  redirect("/focus");
}

/** Ticks the checklist item Focus suggested, then stays on the same application. */
export async function focusCompleteStepAction(formData: FormData): Promise<void> {
  const applicationId = String(formData.get("subjectId") ?? "");
  const requirementId = String(formData.get("requirementId") ?? "");
  if (!applicationId || !requirementId) return;
  completeRequirement(applicationId, requirementId);
  revalidatePath(`/apply/${applicationId}`);
  revalidateFocus();
  redirect(`/focus?item=application:${applicationId}`);
}

export async function focusMarkSentAction(formData: FormData): Promise<void> {
  const applicationId = String(formData.get("subjectId") ?? "");
  if (!applicationId) return;
  markSent(applicationId);
  revalidatePath(`/apply/${applicationId}`);
  revalidateFocus();
  redirect("/focus?sent=1");
}

/** "Not now": `days` is clamped to 1–60. */
export async function focusSnoozeAction(formData: FormData): Promise<void> {
  const subject = focusSubject(formData);
  if (!subject) return;
  const days = Math.min(60, Math.max(1, Math.round(Number(formData.get("days") ?? 1)) || 1));
  snooze(subject.type, subject.id, days);
  revalidateFocus();
  redirect("/focus");
}

export async function focusDismissAction(formData: FormData): Promise<void> {
  const subject = focusSubject(formData);
  if (!subject) return;
  dismiss(subject.type, subject.id);
  revalidateFocus();
  redirect("/focus");
}

/** Files a deadline found by hand for a festival, residency or publisher. */
export async function focusAddDeadlineAction(formData: FormData): Promise<void> {
  const sourceId = String(formData.get("subjectId") ?? "");
  const closesOn = String(formData.get("closesOn") ?? "");
  if (!sourceId || !closesOn) return;
  const id = addDeadlineForSource({
    sourceId,
    closesOn,
    title: String(formData.get("title") ?? ""),
    url: String(formData.get("url") ?? ""),
  });
  revalidateFocus();
  redirect(id ? `/focus?item=opportunity:${id}` : "/focus");
}

export async function saveFocusSettingsAction(formData: FormData): Promise<void> {
  setFocusKinds(formData.getAll("kinds").map(String));
  setNudgeTime(formData.get("nudge_on") ? String(formData.get("nudge_time") ?? "") : "off");
  revalidatePath("/focus");
}
