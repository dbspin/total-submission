"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { fetchFilmFreewayDetails } from "../imports/filmfreeway-pages";
import { parseImdbCredits } from "../imports/credits";
import { addCredits, setCredits } from "../projects/cast-crew";
import {
  addSubmission,
  createProject,
  deleteProject,
  projectDeletionImpact,
  deleteFile,
  deleteSubmission,
  updateSubmission,
  getProject,
  linkProjectToOpportunity,
  saveFile,
  unlinkProjectFromOpportunity,
  updateProject,
  type FileKind,
  BANK_OWNER_ID,
  copyFileTo,
  getFile,
  type FileOwnerType,
} from "../projects/service";
import { PROJECT_FORMATS, PROJECT_STAGES } from "../projects/constants";
import { SUBMISSION_KINDS, SUBMISSION_STATUSES } from "../db/schema";
import { getSetting, setSetting } from "../settings";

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

/** What deleting a project takes with it. Asked when the dialog opens, not for every card. */
export async function projectDeletionImpactAction(id: string) {
  return projectDeletionImpact(String(id));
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
  "cv",
  "other",
] as const;

const FILE_OWNERS = ["project", "application", "opportunity", "note", "bank"] as const;

/** Upload target depends on the owner, so the right page is revalidated. */
function revalidateOwner(ownerType: string, ownerId: string): void {
  if (ownerType === "project") revalidatePath(`/projects/${ownerId}`);
  if (ownerType === "application") revalidatePath(`/apply/${ownerId}`);
  if (ownerType === "bank") revalidatePath("/apply/answers");
  revalidatePath("/projects");
  revalidatePath("/apply");
}

export async function uploadFileAction(formData: FormData): Promise<void> {
  const ownerType = String(formData.get("ownerType") ?? "");
  const ownerId = String(formData.get("ownerId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "other");
  const file = formData.get("file");

  if (!(FILE_OWNERS as readonly string[]).includes(ownerType) || !ownerId) return;
  if (ownerType === "bank" && ownerId !== BANK_OWNER_ID) return;
  if (!(file instanceof File) || file.size === 0) return;

  await saveFile(
    ownerType as FileOwnerType,
    ownerId,
    file,
    (FILE_KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as FileKind) : "other",
  );

  revalidateOwner(ownerType, ownerId);
}

/** Re-uses a document from the answer bank on an application: a copy lands in its attached files. */
export async function attachBankFileAction(formData: FormData): Promise<void> {
  const fileId = String(formData.get("fileId") ?? "");
  const applicationId = String(formData.get("applicationId") ?? "");
  if (!fileId || !applicationId) return;
  const source = getFile(fileId);
  if (!source || source.ownerType !== "bank") return;

  copyFileTo(fileId, "application", applicationId);
  revalidateOwner("application", applicationId);
}

/** Keeps an attached file in the answer bank so the next application can re-use it. */
export async function keepInBankAction(formData: FormData): Promise<void> {
  const fileId = String(formData.get("fileId") ?? "");
  const source = fileId ? getFile(fileId) : null;
  if (!source || source.ownerType === "bank") return;

  copyFileTo(fileId, "bank", BANK_OWNER_ID);
  revalidatePath("/apply/answers");
  if (source.ownerType === "application") revalidatePath(`/apply/${source.ownerId}`);
  if (source.ownerType === "project") revalidatePath(`/projects/${source.ownerId}`);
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
  const projectId = String(formData.get("projectId") ?? "");
  const outlet = String(formData.get("outlet") ?? "").trim();
  if (!projectId || !outlet) return;

  const kindRaw = String(formData.get("kind") ?? "publication");
  const statusRaw = String(formData.get("status") ?? "sent");
  const dateRaw = String(formData.get("submittedAt") ?? "").trim();
  const respondedRaw = String(formData.get("respondedAt") ?? "").trim();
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
    respondedAt: respondedRaw ? new Date(`${respondedRaw}T12:00:00`) : null,
    feeCents: feeRaw && Number.isFinite(fee) && fee > 0 ? Math.round(fee * 100) : null,
    response: String(formData.get("response") ?? ""),
    url: String(formData.get("url") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  });

  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
}

/** Amends a recorded submission: status, both dates, fee, reply and link. */
export async function updateSubmissionAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id) return;

  const date = (name: string) => {
    const raw = String(formData.get(name) ?? "").trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T12:00:00`) : null;
  };
  const kindRaw = String(formData.get("kind") ?? "");
  const statusRaw = String(formData.get("status") ?? "");
  const feeRaw = String(formData.get("fee") ?? "").trim();
  const fee = Number(feeRaw);

  updateSubmission(id, {
    outlet: String(formData.get("outlet") ?? ""),
    kind: (SUBMISSION_KINDS as readonly string[]).includes(kindRaw) ? (kindRaw as (typeof SUBMISSION_KINDS)[number]) : undefined,
    status: (SUBMISSION_STATUSES as readonly string[]).includes(statusRaw) ? (statusRaw as (typeof SUBMISSION_STATUSES)[number]) : undefined,
    submittedAt: date("submittedAt"),
    respondedAt: date("respondedAt"),
    feeCents: feeRaw && Number.isFinite(fee) && fee > 0 ? Math.round(fee * 100) : null,
    response: String(formData.get("response") ?? ""),
    url: String(formData.get("url") ?? ""),
  });

  if (projectId) revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  revalidatePath("/activity");
}

export async function deleteSubmissionAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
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
