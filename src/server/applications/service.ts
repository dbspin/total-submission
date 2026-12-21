import { createHash } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";

import { countWords } from "@/lib/utils";
import { getDb, getSqlite } from "../db";
import {
  APPLICATION_STATUSES,
  applicationRequirements,
  applications,
  files,
  requirementTemplateItems,
  submissionSnapshots,
} from "../db/schema";
import { getJob, getOpportunity } from "../queries";
import { deleteFile, listFiles } from "../projects/service";
import { spaceForApplication, stopSharing } from "../shared/space";
import { templateForJob, templateForOpportunity } from "./templates";

export type SnapshotManifest = {
  version: 1;
  application: {
    id: string;
    title: string;
    organisation: string | null;
    subjectKind: "funding" | "job";
    status: string;
    submittedAt: string | null;
    referenceNo: string | null;
  };
  subject: { url: string | null; opportunityId: string | null; jobId: string | null };
  requirements: Array<{
    label: string;
    kind: string;
    status: string;
    words: number;
    answer: string | null;
  }>;
  files: Array<{ title: string; sha256: string | null; storagePath: string | null }>;
  totals: { requirements: number; done: number };
};

/**
 * Immutable record of what is being sent, and when.
 *
 * Includes the answers, not just the attached files — a form-field-only
 * application has to be provable too. The hash covers the manifest exactly as
 * stored, so it can be re-verified later.
 */
/** Builds the manifest without storing it — used by snapshots and pack export. */
export function buildManifest(applicationId: string): SnapshotManifest | null {
  const db = getDb();
  const application = db
    .select()
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get();
  if (!application) return null;

  const requirements = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, applicationId))
    .orderBy(asc(applicationRequirements.position))
    .all();

  const attached = db
    .select()
    .from(files)
    .where(and(eq(files.ownerType, "application"), eq(files.ownerId, applicationId)))
    .all();

  return {
    version: 1,
    application: {
      id: application.id,
      title: application.title,
      organisation: application.organisation,
      subjectKind: application.subjectKind,
      status: application.status,
      submittedAt: application.submittedAt ? application.submittedAt.toISOString() : null,
      referenceNo: application.referenceNo,
    },
    subject: {
      url: application.sourceUrl,
      opportunityId: application.opportunityId,
      jobId: application.jobId,
    },
    requirements: requirements.map((requirement) => ({
      label: requirement.label,
      kind: requirement.kind,
      status: requirement.status,
      words: countWords(requirement.answerMarkdown ?? ""),
      answer: requirement.answerMarkdown,
    })),
    files: attached.map((file) => ({
      title: file.title,
      sha256: file.sha256,
      storagePath: file.storagePath,
    })),
    totals: {
      requirements: requirements.length,
      done: requirements.filter((requirement) => requirement.status === "done").length,
    },
  };
}

/**
 * Immutable record of what is being sent, and when.
 *
 * Includes the answers, not just the attached files — a form-field-only
 * application has to be provable too. The hash covers the manifest exactly as
 * stored, so it can be re-verified later.
 */
export function takeSnapshot(applicationId: string, notes?: string): string | null {
  const manifest = buildManifest(applicationId);
  if (!manifest) return null;

  const json = JSON.stringify(manifest, null, 2);
  const hash = createHash("sha256").update(json).digest("hex");

  getDb()
    .insert(submissionSnapshots)
    .values({
      id: crypto.randomUUID(),
      applicationId,
      manifestJson: json,
      packSha256: hash,
      notes: notes ?? null,
    })
    .run();

  return hash;
}

export function applicationProgress(applicationId: string): { done: number; total: number } {
  const rows = getDb()
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, applicationId))
    .all();

  return {
    done: rows.filter((row) => row.status === "done").length,
    total: rows.length,
  };
}
function createApplication(input: {
  subjectKind: "funding" | "job";
  opportunityId?: string | null;
  jobId?: string | null;
  title: string;
  organisation?: string | null;
  sourceUrl?: string | null;
  templateKey: string;
  nextActionAt?: Date | null;
}): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date();

  db.insert(applications)
    .values({
      id,
      subjectKind: input.subjectKind,
      opportunityId: input.opportunityId ?? null,
      jobId: input.jobId ?? null,
      title: input.title,
      organisation: input.organisation ?? null,
      sourceUrl: input.sourceUrl ?? null,
      templateKey: input.templateKey,
      status: "draft",
      nextActionAt: input.nextActionAt ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const items = db
    .select()
    .from(requirementTemplateItems)
    .where(eq(requirementTemplateItems.templateId, input.templateKey))
    .orderBy(asc(requirementTemplateItems.position))
    .all();

  items.forEach((item, index) => {
    db.insert(applicationRequirements)
      .values({
        id: crypto.randomUUID(),
        applicationId: id,
        label: item.label,
        kind: item.kind,
        wordLimit: item.wordLimit,
        charLimit: item.charLimit,
        notes: item.notes,
        position: index,
      })
      .run();
  });

  return id;
}

/**
 * Starts an application on a Research call for one of the person's own projects and puts it
 * straight into a status. Every application belongs to a call or a job, so a call is required.
 */
export function createApplicationForProject(input: {
  projectId: string;
  opportunityId: string;
  status: (typeof APPLICATION_STATUSES)[number];
}): string | null {
  const id = createApplicationFromOpportunity(input.opportunityId);
  if (!id) return null;
  getDb()
    .update(applications)
    .set({ projectId: input.projectId, status: input.status, updatedAt: new Date() })
    .where(eq(applications.id, id))
    .run();
  return id;
}

/** "Apply" on a job advert. Everything needed is snapshotted onto the application. */
export function createApplicationFromJob(jobId: string): string | null {
  const job = getJob(jobId);
  if (!job) return null;

  return createApplication({
    subjectKind: "job",
    jobId: job.id,
    title: job.title,
    organisation: job.employer ?? job.sourceName,
    sourceUrl: job.url,
    templateKey: templateForJob(job.categoryKey),
    nextActionAt: job.expiresAt,
  });
}

/** "Start an application" on a funding opportunity. */
export function createApplicationFromOpportunity(opportunityId: string): string | null {
  const opportunity = getOpportunity(opportunityId);
  if (!opportunity) return null;

  return createApplication({
    subjectKind: "funding",
    opportunityId: opportunity.id,
    title: opportunity.title,
    organisation: opportunity.sourceName,
    sourceUrl: opportunity.url,
    templateKey: templateForOpportunity(opportunity.sourceId),
    nextActionAt: opportunity.closesAt,
  });
}

export type ApplicationDeletionImpact = { checklist: number; snapshots: number; files: number; shared: "own" | "project" | null };

/** What deleting an application removes, so the dialog can say so. */
export function applicationDeletionImpact(id: string): ApplicationDeletionImpact {
  const db = getDb();
  return {
    checklist: db.select().from(applicationRequirements).where(eq(applicationRequirements.applicationId, id)).all().length,
    snapshots: db.select().from(submissionSnapshots).where(eq(submissionSnapshots.applicationId, id)).all().length,
    files: listFiles("application", id).length,
    shared: spaceForApplication(id)
      ? "own"
      : (() => {
          const projectId = db.select({ p: applications.projectId }).from(applications).where(eq(applications.id, id)).get()?.p;
          return projectId && spaceForApplication(projectId) ? "project" : null;
        })(),
  };
}

/**
 * Deletes an application with its checklist, snapshots and attached files. The
 * funding call or job it came from is untouched. A shared application stops
 * being shared on this Mac; the other people keep their copy.
 */
export function deleteApplication(id: string): boolean {
  const db = getDb();
  if (!db.select({ id: applications.id }).from(applications).where(eq(applications.id, id)).get()) return false;
  for (const file of listFiles("application", id)) deleteFile(file.id);
  stopSharing(id);
  // A clash held on it (or its checklist) has nothing left to settle.
  getSqlite()
    .prepare(
      `DELETE FROM shared_conflicts WHERE (table_name = 'applications' AND row_id = ?)
          OR (table_name = 'application_requirements'
              AND row_id IN (SELECT id FROM application_requirements WHERE application_id = ?))`,
    )
    .run(id, id);
  db.delete(applications).where(eq(applications.id, id)).run(); // checklist and snapshots cascade
  return true;
}
