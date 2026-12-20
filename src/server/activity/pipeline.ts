import { getSqlite } from "../db";
import { lastSpaceResult, listSpaces, openConflictCount } from "../shared/space";
import { lastActivityAt } from "../shared/activity";

/**
 * One list of everything that is going out: applications being prepared,
 * everything already submitted (applications and project submissions), what
 * has been decided, and which of it is shared with someone.
 */

export type Stage = "preparing" | "submitted" | "decided";

export type PipelineItem = {
  key: string;
  kind: "application" | "submission";
  title: string;
  /** Funder, outlet or the project it sits under. */
  detail: string;
  status: string;
  stage: Stage;
  href: string;
  /** When it went out, or the next date to act on. */
  date: number | null;
  dateLabel: "sent" | "next step" | null;
  done: number | null;
  total: number | null;
  /** Names of the people it is shared with, or null when it is not shared. */
  sharedWith: string[] | null;
  clashes: number;
};

const APP_STAGE: Record<string, Stage> = {
  draft: "preparing",
  gathering_docs: "preparing",
  ready: "preparing",
  submitted: "submitted",
  under_review: "submitted",
  awarded: "decided",
  rejected: "decided",
  withdrawn: "decided",
};
const SUBMISSION_STAGE: Record<string, Stage> = {
  sent: "submitted",
  no_response: "submitted",
  accepted: "decided",
  rejected: "decided",
  withdrawn: "decided",
};

export const STATUS_WORDS: Record<string, string> = {
  draft: "Draft",
  gathering_docs: "Gathering docs",
  ready: "Ready to send",
  submitted: "Submitted",
  under_review: "Under review",
  awarded: "Awarded",
  rejected: "Unsuccessful",
  withdrawn: "Withdrawn",
  sent: "Sent",
  no_response: "No response",
  accepted: "Accepted",
};

export function listPipeline(): PipelineItem[] {
  const sqlite = getSqlite();

  // Who each shared thing is shared with, and any clashes waiting.
  const shared = new Map<string, { with: string[]; clashes: number }>();
  for (const space of listSpaces()) {
    const result = lastSpaceResult(space.id);
    shared.set(space.projectId, {
      with: (result?.members ?? []).filter((m) => !m.error).map((m) => m.name),
      clashes: openConflictCount(space.id),
    });
  }

  const apps = sqlite
    .prepare(
      `SELECT a.id, a.title, a.status, a.organisation, a.project_id, a.submitted_at, a.next_action_at,
              p.title AS project_title,
              (SELECT COUNT(*) FROM application_requirements r WHERE r.application_id = a.id AND r.status != 'not_applicable') AS total,
              (SELECT COUNT(*) FROM application_requirements r WHERE r.application_id = a.id AND r.status = 'done') AS done
         FROM applications a LEFT JOIN projects p ON p.id = a.project_id`,
    )
    .all() as Array<{
    id: string;
    title: string;
    status: string;
    organisation: string | null;
    project_id: string | null;
    submitted_at: number | null;
    next_action_at: number | null;
    project_title: string | null;
    total: number;
    done: number;
  }>;
  const subs = sqlite
    .prepare(
      `SELECT s.id, s.outlet, s.kind, s.status, s.submitted_at, s.project_id, p.title AS project_title
         FROM project_submissions s JOIN projects p ON p.id = s.project_id`,
    )
    .all() as Array<{ id: string; outlet: string; kind: string; status: string; submitted_at: number | null; project_id: string; project_title: string }>;

  const items: PipelineItem[] = [];
  for (const app of apps) {
    const stage = APP_STAGE[app.status] ?? "preparing";
    const own = shared.get(app.id);
    const viaProject = app.project_id ? shared.get(app.project_id) : undefined;
    const link = own ?? viaProject;
    items.push({
      key: `a:${app.id}`,
      kind: "application",
      title: app.title,
      detail: [app.organisation, app.project_title].filter(Boolean).join(" · "),
      status: app.status,
      stage,
      href: `/apply/${app.id}`,
      date: stage === "preparing" ? app.next_action_at : app.submitted_at,
      dateLabel: stage === "preparing" ? (app.next_action_at ? "next step" : null) : app.submitted_at ? "sent" : null,
      done: app.total > 0 ? app.done : null,
      total: app.total > 0 ? app.total : null,
      sharedWith: link ? link.with : null,
      clashes: own?.clashes ?? 0,
    });
  }
  for (const sub of subs) {
    const link = shared.get(sub.project_id);
    items.push({
      key: `s:${sub.id}`,
      kind: "submission",
      title: sub.outlet,
      detail: sub.project_title,
      status: sub.status,
      stage: SUBMISSION_STAGE[sub.status] ?? "submitted",
      href: `/projects/${sub.project_id}`,
      date: sub.submitted_at,
      dateLabel: sub.submitted_at ? "sent" : null,
      done: null,
      total: null,
      sharedWith: link ? link.with : null,
      clashes: 0,
    });
  }

  const order: Record<Stage, number> = { preparing: 0, submitted: 1, decided: 2 };
  items.sort((a, b) => {
    if (a.stage !== b.stage) return order[a.stage] - order[b.stage];
    // Preparing: soonest next step first, undated last. Otherwise newest first.
    if (a.stage === "preparing") return (a.date ?? Infinity) - (b.date ?? Infinity);
    return (b.date ?? 0) - (a.date ?? 0);
  });
  return items;
}

export type SharedSummary = {
  id: string;
  kind: "project" | "application";
  title: string;
  href: string;
  folder: string;
  people: string[];
  lastSyncAt: number | null;
  lastChangeAt: number | null;
  clashes: number;
  problem: string | null;
};

export function listSharedSummaries(): SharedSummary[] {
  return listSpaces().map((space) => {
    const result = lastSpaceResult(space.id);
    return {
      id: space.id,
      kind: space.kind,
      title: space.name,
      href: space.kind === "application" ? `/apply/${space.projectId}#shared` : `/projects/${space.projectId}#shared`,
      folder: space.folder,
      people: (result?.members ?? []).filter((m) => !m.error).map((m) => m.name),
      lastSyncAt: space.lastSyncAt,
      lastChangeAt: lastActivityAt(space.id),
      clashes: openConflictCount(space.id),
      problem: result && !result.ok ? result.message : null,
    };
  });
}
