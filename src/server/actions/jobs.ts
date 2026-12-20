"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb } from "../db";
import { jobs, researchNotes } from "../db/schema";
import { DEFAULT_JOB_CATEGORIES, type CategoryOverride } from "../jobs/categories";
import { rescoreAllJobs } from "../jobs/match";
import { refreshAllJobBoards } from "../jobs/run";
import { setSetting } from "../settings";
import { numberField } from "./form";

const JOB_LOCATIONS = ["IE", "GB", "DE", "GE"] as const;

/**
 * Saves the Job search settings, then re-ranks every stored posting so the
 * change is visible immediately rather than at the next fetch.
 */
export async function saveJobSettingsAction(formData: FormData): Promise<void> {
  setSetting("jobs.enabled", formData.has("jobs_enabled") ? "true" : "false");

  const locations = JOB_LOCATIONS.filter((code) => formData.has(`loc_${code}`));
  setSetting("jobs.locations", locations.join(","));
  setSetting("jobs.include_remote", formData.has("include_remote") ? "true" : "false");

  const minScore = numberField(formData, "min_score");
  if (minScore !== null) {
    setSetting("jobs.min_score", String(Math.max(0, Math.min(100, Math.round(minScore)))));
  }

  const digest = String(formData.get("digest") ?? "daily");
  setSetting("jobs.digest", digest === "off" ? "off" : "daily");
  setSetting("jobs.exclude_terms", String(formData.get("exclude_terms") ?? "").trim());

  // Categories are stored as overrides only, so untouched ones keep following
  // the built-in vocabulary.
  const overrides: CategoryOverride[] = [];
  for (const category of DEFAULT_JOB_CATEGORIES) {
    const enabled = formData.has(`cat_${category.id}`);
    const keywords = String(formData.get(`kw_${category.id}`) ?? "")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean);

    const override: CategoryOverride = { id: category.id };
    let changed = false;

    if (enabled !== category.enabled) {
      override.enabled = enabled;
      changed = true;
    }
    if (keywords.length > 0 && keywords.join("|") !== category.terms.en.join("|")) {
      override.terms = { en: keywords };
      changed = true;
    }
    if (changed) overrides.push(override);
  }
  setSetting("jobs.categories", JSON.stringify(overrides));

  rescoreAllJobs();

  revalidatePath("/settings");
  revalidatePath("/jobs");
}

/** Manual "check the boards now", from Settings or the Jobs tab. */
export async function refreshJobsAction(): Promise<void> {
  await refreshAllJobBoards();
  rescoreAllJobs();
  revalidatePath("/settings");
  revalidatePath("/jobs");
  revalidatePath("/");
}

export async function toggleJobStarAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const db = getDb();
  const row = db.select({ starred: jobs.starred }).from(jobs).where(eq(jobs.id, id)).get();
  if (!row) return;

  db.update(jobs)
    .set({ starred: !row.starred, updatedAt: new Date() })
    .where(eq(jobs.id, id))
    .run();

  revalidatePath("/focus");
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${id}`);
}

export async function addJobNoteAction(formData: FormData): Promise<void> {
  const jobId = String(formData.get("jobId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!jobId || !title) return;

  getDb()
    .insert(researchNotes)
    .values({ id: crypto.randomUUID(), title, bodyMd: body, jobId })
    .run();

  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
}

export async function deleteJobNoteAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const jobId = String(formData.get("jobId") ?? "");
  if (!id) return;

  getDb().delete(researchNotes).where(eq(researchNotes.id, id)).run();

  if (jobId) revalidatePath(`/jobs/${jobId}`);
}
