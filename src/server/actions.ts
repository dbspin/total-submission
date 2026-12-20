"use server";

import { findStarterPack } from "./places/starter-packs";
import { mergePlaces } from "./places/store";
import { eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  createApplicationFromJob,
  createApplicationFromOpportunity,
  takeSnapshot,
} from "./applications/service";
import {
  deleteAnswer,
  getAnswer,
  saveAnswer,
  ANSWER_VARIANTS,
  LANGUAGES,
  type AnswerVariant,
} from "./applications/answers";
import { FORMAT_KEYS } from "./format";
import { THEME_KEY, normalizeTheme } from "@/lib/theme";
import { CELEBRATION_KEY, SOUND_KEY } from "@/lib/celebrate";
import { CURRENCY_CHOICES } from "@/lib/locale";
import { backupDatabase } from "./jobs/backup";
import { runSync, syncFolder } from "./sync/engine";
import { fetchFilmFreewayDetails } from "./imports/filmfreeway-pages";
import { parseImdbCredits } from "./imports/credits";
import { addCredits, setCredits } from "./projects/cast-crew";
import { importFromDocuments, importTexts, type FileReport } from "./imports/manifests";
import { describeShareImport, importShareFile } from "./share/share";
import { clearSampleData, loadSampleData } from "./sample/sample-data";
import { FILMFREEWAY_SHEET_HEADER, documentsDir, ensureDocumentsDir, importsDir } from "./db/paths";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getSecret, clearSecretCache, deleteSecret, setSecret } from "./secrets";
import { activeProvider, aiReady, baseUrlOverride } from "./llm/client";
import { checkApplication, draftAnswer, type CheckResult, type DraftResult } from "./llm/drafting";
import { isProvider, type LlmProvider } from "./llm/providers";
import { applicationForOpportunity, binOpportunity, unbinOpportunity } from "./queries";
import {
  addDeadlineForSource,
  completeRequirement,
  dismiss,
  logFocus,
  markSent,
  setFocusKinds,
  setNudgeTime,
  snooze,
} from "./focus/service";
import { captureOpportunityFromUrl } from "./opportunities/capture";
import {
  addSubmission,
  createProject,
  deleteProject,
  deleteFile,
  deleteSubmission,
  getProject,
  linkProjectToOpportunity,
  saveFile,
  unlinkProjectFromOpportunity,
  updateProject,
  type FileKind,
  type FileOwnerType,
} from "./projects/service";
import { PROJECT_FORMATS, PROJECT_STAGES } from "./projects/constants";
import { getDb } from "./db";
import {
  applicationRequirements,
  applications,
  events,
  FOCUS_SUBJECT_TYPES,
  jobs,
  notifications,
  type FocusSubjectType,
  researchNotes,
  SUBMISSION_KINDS,
  SUBMISSION_STATUSES,
} from "./db/schema";
import { DEFAULT_JOB_CATEGORIES, type CategoryOverride } from "./jobs/categories";
import { rescoreAllJobs } from "./jobs/match";
import { refreshAllJobBoards } from "./jobs/run";
import { archivePastEvents, refreshAllEventSources, rescoreAllEvents } from "./events/run";
import { EVENT_KINDS as ALL_EVENT_KINDS } from "./db/schema";
import { refreshAllSources } from "./scrapers/run";
import { DISCLAIMER_SETTING } from "@/lib/disclaimer";
import { getSetting, setSetting } from "./settings";
import {
  allowedCountryCodes,
  FOCUS_IDS,
  JOB_BOARD_COUNTRIES,
  hiddenSections,
  loadProfile,
  saveProfile,
  skipProfileSetup,
} from "./profile";
import { parseOverrides } from "./jobs/categories";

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

/** Flips the app between its two looks: "field" (calm hardware) and "loud" (graphic poster). */
export async function setLookAction(formData: FormData): Promise<void> {
  const look = formData.get("look") === "loud" ? "loud" : "field";
  setSetting("ui.look", look);
  revalidatePath("/", "layout");
}

/** Settings → Appearance: follow the computer's light/dark setting, or force one. */
export async function setThemeAction(formData: FormData): Promise<void> {
  setSetting(THEME_KEY, normalizeTheme(String(formData.get("theme") ?? "")));
  revalidatePath("/", "layout");
}

/** Settings → Celebration: switch the submitted tick and its bell on or off. */
export async function saveCelebrationAction(formData: FormData): Promise<void> {
  setSetting(SOUND_KEY, formData.has("sound") ? "true" : "false");
  setSetting(CELEBRATION_KEY, formData.has("celebration") ? "true" : "false");
  revalidatePath("/", "layout");
}

const JOB_LOCATIONS = ["IE", "GB", "DE", "GE"] as const;

/**
 * Saves the Job search settings, then re-ranks every stored posting so the
 * change is visible immediately rather than at the next fetch.
 */
/** A number from a form, or null when the field is empty or missing: never a silent zero. */
function numberField(formData: FormData, name: string): number | null {
  const raw = String(formData.get(name) ?? "").trim();
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : null;
}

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

/** Manual "check listings" on the Events tab. */
export async function refreshEventsAction(): Promise<void> {
  await refreshAllEventSources();
  archivePastEvents();
  revalidatePath("/events");
  revalidatePath("/settings");
}

/** Settings → Money and dates. Only changes how things are shown; stored values stay as they are. */
export async function saveFormatSettingsAction(formData: FormData): Promise<void> {
  const currency = String(formData.get("currency") ?? "auto");
  const allowed: string[] = ["auto", "custom", ...CURRENCY_CHOICES];
  setSetting(FORMAT_KEYS.currency, allowed.includes(currency) ? currency : "auto");
  setSetting(FORMAT_KEYS.symbol, String(formData.get("currency_symbol") ?? "").trim().slice(0, 4));
  const dates = String(formData.get("dates") ?? "auto");
  setSetting(FORMAT_KEYS.dates, ["auto", "dmy", "mdy"].includes(dates) ? dates : "auto");
  revalidatePath("/", "layout");
}

/** Settings → Events. Re-scores every stored event so the change shows at once. */
export async function saveEventSettingsAction(formData: FormData): Promise<void> {
  setSetting("events.enabled", formData.has("events_enabled") ? "true" : "false");
  setSetting("events.hidden_kinds", ALL_EVENT_KINDS.filter((kind) => formData.has(`hide_${kind}`)).join(","));

  const minScore = numberField(formData, "min_score");
  if (minScore !== null) {
    setSetting("events.min_score", String(Math.max(0, Math.min(100, Math.round(minScore)))));
  }
  const maxPrice = numberField(formData, "max_price");
  if (maxPrice !== null) {
    setSetting("events.max_price", String(Math.max(0, Math.min(200, Math.round(maxPrice)))));
  }
  const terms = (name: string) =>
    String(formData.get(name) ?? "")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean)
      .join(", ");
  setSetting("events.extra_terms", terms("extra_terms"));
  setSetting("events.mute_terms", terms("mute_terms"));

  rescoreAllEvents();
  revalidatePath("/settings");
  revalidatePath("/events");
}

export async function toggleEventStarAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const db = getDb();
  const row = db.select({ starred: events.starred }).from(events).where(eq(events.id, id)).get();
  if (!row) return;

  db.update(events)
    .set({ starred: !row.starred, updatedAt: new Date() })
    .where(eq(events.id, id))
    .run();

  revalidatePath("/focus");
  revalidatePath("/events");
  revalidatePath(`/events/${id}`);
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

/* ------------------------------------------------------------------ */
/* Applications                                                        */
/* ------------------------------------------------------------------ */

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
    submittedAt?: Date;
  } = { status: status as (typeof APPLICATION_STATUSES)[number], updatedAt: now };

  if (status === "submitted") patch.submittedAt = now;

  getDb().update(applications).set(patch).where(eq(applications.id, id)).run();

  // Marking something submitted freezes proof of exactly what went out.
  if (status === "submitted") {
    takeSnapshot(id, "Taken automatically when marked submitted");
  }

  revalidatePath(`/apply/${id}`);
  revalidatePath("/apply");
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

/* ------------------------------------------------------------------ */
/* Projects and files                                                  */
/* ------------------------------------------------------------------ */

export async function createProjectAction(formData: FormData): Promise<void> {
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;

  const format = String(formData.get("format") ?? "feature");
  const stage = String(formData.get("stage") ?? "idea");

  const id = createProject({
    title,
    format: (PROJECT_FORMATS as readonly string[]).includes(format)
      ? (format as (typeof PROJECT_FORMATS)[number])
      : "feature",
    stage: (PROJECT_STAGES as readonly string[]).includes(stage)
      ? (stage as (typeof PROJECT_STAGES)[number])
      : "idea",
    logline: String(formData.get("logline") ?? "").trim() || undefined,
    synopsisMd: String(formData.get("synopsis") ?? "").trim() || undefined,
  });

  revalidatePath("/projects");
  redirect(`/projects/${id}`);
}

export async function updateProjectAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const format = String(formData.get("format") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const budget = Number(formData.get("budget"));

  updateProject(id, {
    title: String(formData.get("title") ?? "").trim() || undefined,
    logline: String(formData.get("logline") ?? "").trim(),
    synopsisMd: String(formData.get("synopsis") ?? "").trim(),
    ...((PROJECT_FORMATS as readonly string[]).includes(format)
      ? { format: format as (typeof PROJECT_FORMATS)[number] }
      : {}),
    ...((PROJECT_STAGES as readonly string[]).includes(stage)
      ? { stage: stage as (typeof PROJECT_STAGES)[number] }
      : {}),
    ...(Number.isFinite(budget) && budget > 0 ? { budgetTarget: Math.round(budget) } : {}),
  });

  revalidatePath(`/projects/${id}`);
  revalidatePath("/projects");
}

export async function deleteProjectAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  deleteProject(id);
  revalidatePath("/projects");
  revalidatePath("/apply");
  revalidatePath("/research");
  redirect("/projects");
}

const FILE_KINDS = [
  "script",
  "treatment",
  "budget",
  "letter",
  "proof",
  "image",
  "link",
  "other",
] as const;

const FILE_OWNERS = ["project", "application", "opportunity", "note"] as const;

/** Upload target depends on the owner, so the right page is revalidated. */
function revalidateOwner(ownerType: string, ownerId: string): void {
  if (ownerType === "project") revalidatePath(`/projects/${ownerId}`);
  if (ownerType === "application") revalidatePath(`/apply/${ownerId}`);
  revalidatePath("/projects");
  revalidatePath("/apply");
}

export async function uploadFileAction(formData: FormData): Promise<void> {
  const ownerType = String(formData.get("ownerType") ?? "");
  const ownerId = String(formData.get("ownerId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "other");
  const file = formData.get("file");

  if (!(FILE_OWNERS as readonly string[]).includes(ownerType) || !ownerId) return;
  if (!(file instanceof File) || file.size === 0) return;

  await saveFile(
    ownerType as FileOwnerType,
    ownerId,
    file,
    (FILE_KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as FileKind) : "other",
  );

  revalidateOwner(ownerType, ownerId);
}

export async function deleteFileAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const ownerType = String(formData.get("ownerType") ?? "");
  const ownerId = String(formData.get("ownerId") ?? "");
  if (!id) return;

  deleteFile(id);
  if (ownerType && ownerId) revalidateOwner(ownerType, ownerId);
}

/**
 * Records a writing submission. Repeatable by design: seventeen magazines for one
 * story is the normal case, not an error.
 */
export async function addSubmissionAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("project_id") ?? "");
  const outlet = String(formData.get("outlet") ?? "").trim();
  if (!projectId || !outlet) return;

  const kindRaw = String(formData.get("kind") ?? "publication");
  const statusRaw = String(formData.get("status") ?? "sent");
  const dateRaw = String(formData.get("submitted_at") ?? "").trim();
  const feeRaw = String(formData.get("fee") ?? "").trim();
  const fee = Number(feeRaw);

  addSubmission({
    projectId,
    outlet,
    kind: (SUBMISSION_KINDS as readonly string[]).includes(kindRaw)
      ? (kindRaw as (typeof SUBMISSION_KINDS)[number])
      : "publication",
    status: (SUBMISSION_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as (typeof SUBMISSION_STATUSES)[number])
      : "sent",
    submittedAt: dateRaw ? new Date(`${dateRaw}T12:00:00`) : null,
    feeCents: feeRaw && Number.isFinite(fee) && fee > 0 ? Math.round(fee * 100) : null,
    response: String(formData.get("response") ?? ""),
    url: String(formData.get("url") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  });

  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
}

export async function deleteSubmissionAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("project_id") ?? "");
  if (!id) return;

  deleteSubmission(id);

  if (projectId) revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
}

export async function linkOpportunityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("projectId") ?? "");
  const opportunityId = String(formData.get("opportunityId") ?? "");
  if (!projectId || !opportunityId) return;

  linkProjectToOpportunity(projectId, opportunityId);
  revalidatePath(`/projects/${projectId}`);
}

export async function unlinkOpportunityAction(formData: FormData): Promise<void> {
  const projectId = String(formData.get("projectId") ?? "");
  const opportunityId = String(formData.get("opportunityId") ?? "");
  if (!projectId || !opportunityId) return;

  unlinkProjectFromOpportunity(projectId, opportunityId);
  revalidatePath(`/projects/${projectId}`);
}

/* ------------------------------------------------------------------ */
/* Answer bank                                                         */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Binning opportunities                                               */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* AI capture, spend settings and backups                              */
/* ------------------------------------------------------------------ */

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

/** Remembers that the first-run disclaimer was accepted on this Mac. */
export async function acknowledgeDisclaimerAction(): Promise<void> {
  setSetting(DISCLAIMER_SETTING, new Date().toISOString());
  revalidatePath("/", "layout");
}

export async function backupNowAction(): Promise<void> {
  backupDatabase();
  revalidatePath("/settings");
}

/**
 * Saves the sync folder and this computer's name, then syncs straight away so
 * the person sees whether the folder works. `intent=stop` turns sync off.
 */
export async function saveDeviceNameAction(formData: FormData): Promise<void> {
  setSetting("sync.device_name", String(formData.get("device_name") ?? "").trim().slice(0, 60));
  revalidatePath("/settings");
}

export async function saveSyncSettingsAction(formData: FormData): Promise<void> {
  const intent = String(formData.get("intent") ?? "save");
  if (intent === "stop") {
    setSetting("sync.folder", "");
    revalidatePath("/settings");
    return;
  }

  const folder = String(formData.get("folder") ?? "").trim();
  if (formData.has("device_name")) await saveDeviceNameAction(formData);

  let failure: string | null = null;
  if (!folder.startsWith("/") && !folder.startsWith("~")) {
    failure = "Give the full path of a folder, starting with / or ~.";
  } else {
    setSetting("sync.folder", folder);
    try {
      mkdirSync(syncFolder()!, { recursive: true });
      const result = runSync();
      if (!result.ok) failure = result.message;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }

  revalidatePath("/settings");
  revalidatePath("/projects");
  revalidatePath("/apply");
  if (failure) redirect(`/settings?sync_error=${encodeURIComponent(failure.slice(0, 240))}`);
}

export async function syncNowAction(): Promise<void> {
  const result = runSync();
  revalidatePath("/settings");
  revalidatePath("/projects");
  revalidatePath("/apply");
  if (!result.ok) redirect(`/settings?sync_error=${encodeURIComponent(result.message.slice(0, 240))}`);
}

/** One line for Settings about what an import did, e.g. "12 added, 30 skipped, 3 need titles." */
function importSummary(reports: FileReport[], source: string): string {
  if (reports.length === 0) return `No lists found ${source}.`;
  const unread = reports.filter((report) => report.kind === "unknown");
  const added = reports.reduce((sum, report) => sum + report.created.length, 0);
  const skipped = reports.reduce((sum, report) => sum + report.skipped.length, 0);
  const errors = reports.filter((report) => report.kind !== "unknown").flatMap((report) => report.errors);
  const needTitles = errors.filter((e) => /without a title|only a number|no title|no film/i.test(e)).length;
  const other = errors.length - needTitles;

  const parts = [`${added} added`, `${skipped} skipped`];
  if (needTitles > 0) parts.push(`${needTitles} need${needTitles === 1 ? "s" : ""} a title`);
  if (other > 0) parts.push(`${other} not understood`);
  let summary = `${parts.join(", ")}. Anything already here is skipped.`;
  if (unread.length > 0) summary += ` Couldn't read: ${unread.map((report) => report.errors[0]).join("; ")}`;
  else if (other > 0) summary += ` e.g. ${errors.find((e) => !/without a title|only a number|no title|no film/i.test(e))}`;
  return summary;
}

export async function importFromDocumentsAction(): Promise<void> {
  ensureDocumentsDir();
  let summary: string;
  try {
    summary = importSummary(importFromDocuments(), "in the Imports folder");
  } catch (error) {
    summary = `Import failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/**
 * Imports files the person picks anywhere on their computer (JSON lists,
 * Submittable exports, FilmFreeway sheets). Nothing is copied into Imports:
 * the files are read once and left where they are.
 */
export async function importChosenFilesAction(formData: FormData): Promise<void> {
  let summary: string;
  try {
    const files = formData
      .getAll("files")
      .filter((value): value is File => typeof value === "object" && value !== null && "text" in value && value.size > 0);
    const entries = await Promise.all(files.map(async (file) => ({ file: file.name, text: await file.text() })));
    summary = entries.length === 0 ? "No file was chosen." : importSummary(importTexts(entries), "in the chosen files");
  } catch (error) {
    summary = `Import failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  // The first-run setup imports too, and wants the person back on its last step.
  const back = formData.get("return_to") === "welcome" ? "/welcome?step=import&" : "/settings?";
  redirect(`${back}import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/** One click: reads the person's public FilmFreeway profile and fills their films' blank details. */
export async function fetchFilmFreewayDetailsAction(formData: FormData): Promise<void> {
  const profile = String(formData.get("profile") ?? "").trim();
  let summary: string;
  try {
    const report = await fetchFilmFreewayDetails(profile);
    if (report.errors.length > 0 && report.created.length === 0 && report.skipped.length === 0) {
      summary = `Couldn't fetch film details: ${report.errors[0]}`;
    } else {
      setSetting("filmfreeway.profile", profile);
      const bits = [`Filled details for ${report.created.length} film${report.created.length === 1 ? "" : "s"}.`];
      const already = report.skipped.filter((line) => line.includes("already filled")).length;
      if (already) bits.push(`${already} already had details.`);
      const others = report.skipped.length - already;
      if (others) bits.push(`${others} skipped (${report.skipped.find((line) => !line.includes("already filled"))}).`);
      if (report.errors.length) bits.push(`${report.errors.length} failed, e.g. ${report.errors[0]}.`);
      summary = bits.join(" ");
    }
  } catch (error) {
    summary = `Couldn't fetch film details: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?import=${encodeURIComponent(summary.slice(0, 400))}`);
}

/** The same fetch, for one film, from the button inside its project. */
export async function fetchProjectFilmDetailsAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const profile = String(formData.get("profile") ?? "").trim() || getSetting("filmfreeway.profile", "");
  const project = getProject(id);
  if (!project) return;
  let summary: string;
  try {
    const report = await fetchFilmFreewayDetails(profile, { onlyTitle: project.title });
    if (report.errors.length > 0 && report.created.length === 0) {
      summary = `Couldn't fetch details: ${report.errors[0]}`;
    } else if (report.created.length > 0) {
      setSetting("filmfreeway.profile", profile);
      summary = `Filled in ${report.created[0].split(": ").slice(1).join(": ") || "details"} from FilmFreeway.`;
    } else {
      setSetting("filmfreeway.profile", profile);
      summary = "Nothing to fill: this film already has its logline, synopsis and the credits FilmFreeway lists.";
    }
  } catch (error) {
    summary = `Couldn't fetch details: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath(`/projects/${id}`);
  revalidatePath("/projects");
  redirect(`/projects/${id}?fetched=${encodeURIComponent(summary.slice(0, 300))}`);
}

/** Saves the cast and crew rows of the project form (role[] and name[] in step). */
export async function saveCastCrewAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id || !getProject(id)) return;
  const roles = formData.getAll("role").map(String);
  const names = formData.getAll("name").map(String);
  setCredits(id, names.map((name, i) => ({ name, role: roles[i] ?? "" })));
  revalidatePath(`/projects/${id}`);
  redirect(`/projects/${id}?fetched=${encodeURIComponent("Saved cast and crew.")}`);
}

/**
 * Adds cast and crew from an IMDb page the person saved or text they pasted.
 * Nothing is fetched from IMDb (its terms forbid automated access), and credits
 * already in the project are never changed.
 */
export async function importImdbCreditsAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id || !getProject(id)) return;
  const file = formData.get("file");
  const pasted = String(formData.get("paste") ?? "");
  let summary: string;
  try {
    const source = file instanceof File && file.size > 0 ? await file.text() : pasted;
    if (!source.trim()) {
      summary = "Choose a saved IMDb page or paste its credits first.";
    } else {
      const found = parseImdbCredits(source);
      const added = found.length ? addCredits(id, found) : [];
      summary = found.length === 0
        ? "Couldn't find any credits in that. Save IMDb's “Full cast & crew” page (File → Save Page As) or paste its text."
        : added.length === 0
          ? `Nothing new: all ${found.length} credits were already listed.`
          : `Added ${added.length} credit${added.length === 1 ? "" : "s"} from IMDb (${found.length - added.length} already listed).`;
    }
  } catch (error) {
    summary = `Couldn't read that: ${error instanceof Error ? error.message : String(error)}`;
  }
  revalidatePath(`/projects/${id}`);
  redirect(`/projects/${id}?fetched=${encodeURIComponent(summary.slice(0, 300))}`);
}

/** Renames a project from the list, for the ones that only came in with a number. */
export async function renameProjectAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!id || !title) return;
  updateProject(id, { title });
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
}

/**
 * Puts a blank FilmFreeway submissions sheet (header row only) in Imports, so
 * a filmmaker can fill it in with Numbers or Excel; never overwrites one.
 */
export async function startFilmFreewaySheetAction(): Promise<void> {
  ensureDocumentsDir();
  const file = path.join(importsDir(), "FilmFreeway submissions.csv");
  const fresh = !existsSync(file);
  if (fresh) writeFileSync(file, FILMFREEWAY_SHEET_HEADER);
  if (process.platform === "darwin") {
    const child = spawn("open", ["-R", file], { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  }
  revalidatePath("/settings");
  const summary = fresh
    ? "Added “FilmFreeway submissions.csv” to Imports. Fill in one row per festival submission, save it as .csv, then press Import lists."
    : "“FilmFreeway submissions.csv” is already in Imports; add rows to it, then press Import lists.";
  redirect(`/settings?import=${encodeURIComponent(summary)}`);
}

/** Imports a share file someone sent; the outcome comes back as `?share=`. */
export async function importShareFileAction(formData: FormData): Promise<void> {
  const file = formData.get("file");
  let summary: string;
  if (!(file instanceof File) || file.size === 0) {
    summary = "Choose a share file first.";
  } else {
    try {
      const data: unknown = JSON.parse(await file.text());
      summary = describeShareImport(importShareFile(data));
    } catch (error) {
      summary =
        error instanceof SyntaxError
          ? "That file isn't a Total Submission share file (it isn't JSON)."
          : `Import failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  revalidatePath("/projects");
  revalidatePath("/settings");
  redirect(`/settings?share=${encodeURIComponent(summary.slice(0, 280))}#share`);
}

/** Shows the documents folder in Finder (macOS only; elsewhere does nothing). */
export async function openDocumentsFolderAction(): Promise<void> {
  ensureDocumentsDir();
  if (process.platform !== "darwin") return;
  const child = spawn("open", [documentsDir()], { stdio: "ignore", detached: true });
  child.on("error", () => {});
  child.unref();
}

/** Settings → Updates. The Mac app reads this from /api/health and never installs on its own. */
export async function saveNotificationSettingsAction(formData: FormData): Promise<void> {
  setSetting("notifications.desktop", formData.has("desktop") ? "true" : "false");
  setSetting("notifications.frequency", formData.get("frequency") === "daily" ? "daily" : "hourly");
  revalidatePath("/settings");
}

export async function saveUpdateSettingsAction(formData: FormData): Promise<void> {
  setSetting("updates.auto_check", formData.has("auto_check") ? "true" : "false");
  revalidatePath("/settings");
}

export async function setAiSettingsAction(formData: FormData): Promise<void> {
  setSetting("llm.enabled", formData.has("llm_enabled") ? "true" : "false");

  const changed = formData.getAll("_changed");
  const previous = activeProvider();
  const chosen = String(formData.get("provider") ?? "").trim().toLowerCase();
  const provider = isProvider(chosen) ? chosen : previous;
  if (provider !== previous) switchProvider(provider);

  const cap = numberField(formData, "cap");
  if (cap !== null && cap >= 0) {
    setSetting("llm.monthly_cap_usd", String(Math.round(cap * 100) / 100));
  }

  // Only a model id or address the person typed is stored, and only for the provider whose box it was.
  const owner = formData.get("model_for") === provider;
  const model = String(formData.get("model") ?? "").trim();
  if (model && owner && changed.includes("model")) {
    setSetting(`llm.model_${provider}`, model);
    setSetting("llm.model_extract", model);
  }
  if (owner && changed.includes("base_url") && provider !== "anthropic") {
    setSetting(`llm.base_url_${provider}`, String(formData.get("base_url") ?? "").trim());
  }

  revalidatePath("/", "layout");
}

/**
 * Each provider keeps its own model id and base URL: park the old one's, bring
 * back the new one's, so neither ever crosses from one provider to the other.
 */
function switchProvider(next: LlmProvider): void {
  const previous = activeProvider();
  if (!getSetting(`llm.model_${previous}`, "")) {
    setSetting(`llm.model_${previous}`, getSetting("llm.model_extract", ""));
  }
  setSetting(`llm.base_url_${previous}`, baseUrlOverride(previous));
  setSetting("llm.base_url", "");
  setSetting("llm.model_extract", getSetting(`llm.model_${next}`, ""));
  setSetting("llm.provider", next);
}

/**
 * Stores or clears a provider key.
 *
 * The key goes to the macOS Keychain — never to SQLite. The in-memory cache is
 * dropped so the next AI call picks the new value without a restart.
 */
export async function saveAiKeyAction(formData: FormData): Promise<void> {
  const provider = String(formData.get("key_provider") ?? "").trim().toLowerCase();
  if (!isProvider(provider)) return;

  const intent = String(formData.get("intent") ?? "save");
  let failure: string | null = null;

  try {
    if (intent === "clear") {
      deleteSecret(provider);
    } else {
      const key = String(formData.get("key") ?? "").trim();
      if (key.length >= 8) {
        setSecret(provider, key);
        clearSecretCache();
        // A first key is no use if another, keyless provider stays selected.
        if (!getSecret(activeProvider())) switchProvider(provider);
      } else {
        failure = "That key looks too short — nothing was saved.";
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }

  clearSecretCache();
  revalidatePath("/", "layout");

  if (failure) redirect(`/settings?ai_key_error=${encodeURIComponent(failure.slice(0, 240))}`);
  if (formData.get("return_to") === "welcome") redirect("/settings#ai");
}

/** The destination the person was shown must still be the one in force. */
const MOVED = "Your AI settings changed since this page opened. Reload it and check where the text will go.";

export async function draftAnswerAction(input: {
  destination: string;
  applicationId: string;
  requirementId: string;
  current: string;
  answerIds: string[];
  instructions: string;
}): Promise<DraftResult> {
  if (aiReady()?.id !== input.destination) return { ok: false, error: MOVED };
  return draftAnswer(input);
}

export async function checkApplicationAction(input: {
  destination: string;
  applicationId: string;
}): Promise<CheckResult> {
  if (aiReady()?.id !== input.destination) return { ok: false, error: MOVED };
  return checkApplication(input.applicationId);
}

/* ------------------------------------------------------------------ */
/* Focus mode                                                          */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Profile and first-run setup                                         */
/* ------------------------------------------------------------------ */

/**
 * Saves the profile from the first-run setup or Settings → Your profile, and
 * carries it into the settings the rest of the app already reads: which job
 * boards and categories are searched, which Focus kinds show, and whether
 * event listings are checked.
 */
/**
 * Stores the profile answers and what follows from them. From Settings, where
 * every click saves, only what actually changed is carried through, so ticking an
 * art form doesn't undo choices made under Job search or on the Focus page.
 */
function applyProfile(formData: FormData, onlyChanges: boolean): void {
  const focus = FOCUS_IDS.filter((id) => formData.getAll("focus").includes(id));
  const countries = allowedCountryCodes().filter((code) => formData.getAll("countries").includes(code));
  const jobsAnswer = String(formData.get("jobs") ?? "");
  const wantsJobs = jobsAnswer === "yes" ? true : jobsAnswer === "no" ? false : null;
  const before = loadProfile();

  saveProfile({ focus, countries, wantsJobs });

  const differs = (a: readonly string[], b: readonly string[]) => [...a].sort().join() !== [...b].sort().join();
  const wantChanged = !onlyChanges || (before.wantsJobs ?? true) !== (wantsJobs ?? true);
  const countriesChanged = !onlyChanges || differs(before.countries, countries);
  const focusChanged = !onlyChanges || differs(before.focus, focus);

  // Jobs: boards and categories follow the answers.
  if (wantsJobs === false && wantChanged) {
    setSetting("jobs.enabled", "false");
  } else if (wantsJobs === true && (wantChanged || countriesChanged)) {
    if (wantChanged) setSetting("jobs.enabled", "true");
    const boardCountries = countries.filter((code) => JOB_BOARD_COUNTRIES.includes(code));
    if (boardCountries.length > 0) setSetting("jobs.locations", boardCountries.join(","));

    const chosen = new Set(formData.getAll("job_categories").map(String));
    if (formData.has("job_categories_shown")) {
      // Keep any keyword edits made in Settings; only the on/off changes.
      const existing = new Map(parseOverrides(getSetting("jobs.categories", "")).map((entry) => [entry.id, entry]));
      const overrides: CategoryOverride[] = [];
      for (const category of DEFAULT_JOB_CATEGORIES) {
        const enabled = chosen.has(category.id);
        const override: CategoryOverride = { id: category.id, terms: existing.get(category.id)?.terms };
        if (!override.terms) delete override.terms;
        if (enabled !== category.enabled) override.enabled = enabled;
        if (override.enabled !== undefined || override.terms) overrides.push(override);
      }
      setSetting("jobs.categories", JSON.stringify(overrides));
    }
    rescoreAllJobs();
  }

  // Focus: festivals are film's, writing calls are writing's, jobs only if wanted.
  const kinds = ["residency", "funding"];
  if (focus.length === 0 || focus.includes("film")) kinds.push("festival");
  if (focus.length === 0 || focus.includes("writing")) kinds.push("writing");
  if (wantsJobs !== false) kinds.push("jobs");
  if (focusChanged || wantChanged) setFocusKinds(kinds);

  // Starter packs ticked in first-run setup add their places (never remove any).
  for (const id of formData.getAll("starter_packs").map(String)) {
    const pack = findStarterPack(id);
    if (pack) mergePlaces(pack.places);
  }

  // Events list Dublin and Berlin only: no point checking them for anyone else.
  const eventsHidden = hiddenSections({ focus, countries, wantsJobs, completedAt: null }).includes("events");
  const wasHidden = hiddenSections(before).includes("events");
  if (eventsHidden) setSetting("events.enabled", "false");
  else if (wasHidden) setSetting("events.enabled", "true");

  revalidatePath("/", "layout");
}

/** First-run setup: save every answer, then move on to the import step. */
export async function saveProfileAction(formData: FormData): Promise<void> {
  applyProfile(formData, false);
  redirect("/welcome?step=import");
}

/** Settings → Your profile, saved on each click. */
export async function saveProfileSettingsAction(formData: FormData): Promise<void> {
  applyProfile(formData, true);
}

/** "Skip for now" on the first-run setup: nothing is narrowed, and it stops appearing. */
export async function skipSetupAction(): Promise<void> {
  skipProfileSetup();
  revalidatePath("/", "layout");
  redirect("/focus");
}

/** Adds the fictional sample data, so a new person can look around. */
export async function loadSampleDataAction(formData: FormData): Promise<void> {
  loadSampleData();
  revalidatePath("/", "layout");
  const back = String(formData.get("return_to") ?? "");
  redirect(back === "welcome" ? "/focus" : "/settings?sample=Sample+data+added.+Clear+it+any+time+from+the+banner+or+here.#sample");
}

/** Removes exactly the sample data and nothing the person made. */
export async function clearSampleDataAction(formData: FormData): Promise<void> {
  clearSampleData();
  revalidatePath("/", "layout");
  const back = String(formData.get("return_to") ?? "");
  redirect(back === "settings" ? "/settings?sample=Sample+data+cleared.#sample" : "/focus");
}
