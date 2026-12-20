"use server";

import { eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { binOpportunity, unbinOpportunity } from "../queries";
import { captureOpportunityFromUrl } from "../opportunities/capture";
import { addManualOpportunity } from "../opportunities/manual";
import { getDb } from "../db";
import { notifications, researchNotes } from "../db/schema";
import { refreshAllSources } from "../scrapers/run";

/** Manual "check now" — quiet, because the user is watching the screen. */
export async function refreshSourcesAction(): Promise<void> {
  await refreshAllSources({ quiet: true });
  revalidatePath("/research");
  revalidatePath("/notifications");
  revalidatePath("/settings");
  revalidatePath("/");
}

export async function addNoteAction(formData: FormData): Promise<void> {
  const opportunityId = String(formData.get("opportunityId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();

  if (!title) return;

  getDb()
    .insert(researchNotes)
    .values({
      id: crypto.randomUUID(),
      title,
      bodyMd: body,
      opportunityId: opportunityId.length > 0 ? opportunityId : null,
    })
    .run();

  if (opportunityId) revalidatePath(`/research/opportunities/${opportunityId}`);
  revalidatePath("/research");
}

export async function deleteNoteAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const opportunityId = String(formData.get("opportunityId") ?? "");
  if (!id) return;

  getDb().delete(researchNotes).where(eq(researchNotes.id, id)).run();

  if (opportunityId) revalidatePath(`/research/opportunities/${opportunityId}`);
  revalidatePath("/research");
}

export async function markAllReadAction(): Promise<void> {
  getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(isNull(notifications.readAt))
    .run();
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function binOpportunityAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  binOpportunity(id);
  revalidatePath("/research");
}

export async function unbinOpportunityAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  unbinOpportunity(id);
  revalidatePath("/research");
}

/**
 * Captures an opportunity from any page with no adapter.
 *
 * Errors come back as a query parameter rather than an exception, because this
 * is reachable with no API key at all — the message needs to be readable.
 */
export async function captureUrlAction(formData: FormData): Promise<void> {
  const url = String(formData.get("url") ?? "").trim();
  if (!url) return;

  const result = await captureOpportunityFromUrl(url);
  if (!result.ok) {
    redirect(`/research?capture_error=${encodeURIComponent(result.error.slice(0, 280))}`);
  }

  revalidatePath("/research");
  redirect(`/research/opportunities/${result.id}`);
}

/**
 * Adds a funding opportunity from typed text. No AI and no key: it works on a
 * fresh install. Errors come back as a query parameter, like the link capture.
 */
export async function addOpportunityByHandAction(formData: FormData): Promise<void> {
  const text = (name: string) => String(formData.get(name) ?? "");
  const result = addManualOpportunity({
    title: text("title"),
    funder: text("funder"),
    url: text("url"),
    deadline: text("deadline"),
    amount: text("amount"),
    eligibility: text("eligibility"),
    notes: text("notes"),
    kind: text("kind"),
    disciplines: formData.getAll("disciplines").map(String),
  });
  if (!result.ok) {
    redirect(`/research?add_error=${encodeURIComponent(result.error.slice(0, 280))}`);
  }
  revalidatePath("/research");
  redirect(`/research/opportunities/${result.id}`);
}
