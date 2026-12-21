import { and, asc, eq, gte, inArray, isNotNull } from "drizzle-orm";

import { hiddenSections, opportunityInScope, profileScope, sourceInScope } from "../profile";
import { getDb } from "../db";
import {
  applicationRequirements,
  applications,
  events,
  focusLog,
  jobs,
  opportunities,
  sources,
  type Discipline,
  type FocusAction,
  type FocusSubjectType,
  type OpportunityKind,
  type RequirementKind,
  type SourceKind,
} from "../db/schema";
import { getSetting, setSetting } from "../settings";
import { takeSnapshot } from "../applications/service";

/**
 * Focus mode: one suggestion at a time.
 *
 * Everything that could be moved forward — a started application, a call that
 * is open, a festival or residency whose next deadline nobody has looked up —
 * becomes a candidate with one small, concrete next step. Candidates are scored
 * by how soon they close and whether they are already under way, and the page
 * shows only the top one. The person can do it, push it back, or let it go;
 * nothing here applies or submits anything on their behalf.
 *
 * Scoring is plain arithmetic so the "why this one" list can say exactly why.
 */

export const FOCUS_KINDS = ["festival", "residency", "writing", "funding", "jobs"] as const;
/** `event` is not a setting: a starred event is always offered (the star is the choice). */
export type FocusKind = (typeof FOCUS_KINDS)[number] | "event";

export const FOCUS_KIND_LABELS: Record<(typeof FOCUS_KINDS)[number], string> = {
  festival: "Film festivals",
  residency: "Residencies",
  writing: "Writing calls",
  funding: "Funding",
  jobs: "Job applications (also starred jobs)",
};

/** One of a kind, for the chip on a card and the "why this one" list. */
export const FOCUS_KIND_SINGULAR: Record<FocusKind, string> = {
  festival: "Film festival",
  residency: "Residency",
  writing: "Writing call",
  funding: "Funding",
  jobs: "Job application",
  event: "Starred event",
};

const SETTINGS_KEY = "focus.kinds";

export type FocusStep = {
  /** Imperative, short: what to do now. */
  verb: string;
  /** One or two sentences on how. */
  detail: string;
  /** A rough size, used as the sprint timer's default. */
  minutes: number;
};

export type FocusItem = {
  key: string;
  type: FocusSubjectType;
  id: string;
  title: string;
  organisation: string | null;
  kind: FocusKind;
  closesAt: Date | null;
  daysLeft: number | null;
  deadlineNote: string | null;
  url: string | null;
  summary: string | null;
  step: FocusStep;
  reasons: string[];
  score: number;
  /** Applications only. */
  progress?: { done: number; total: number };
  requirementId?: string | null;
  /** Opportunities and sources: the source to file a deadline against. */
  sourceId?: string | null;
};

const DAY = 86_400_000;

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export function focusKinds(): FocusKind[] {
  try {
    const parsed = JSON.parse(getSetting(SETTINGS_KEY, "null")) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter((value): value is FocusKind =>
        (FOCUS_KINDS as readonly string[]).includes(String(value)),
      );
    }
  } catch {
    // fall through to the default
  }
  return [...FOCUS_KINDS];
}

export function setFocusKinds(kinds: string[]): void {
  const clean = FOCUS_KINDS.filter((kind) => kinds.includes(kind));
  setSetting(SETTINGS_KEY, JSON.stringify(clean));
}

/* ------------------------------------------------------------------ */
/* Classification and scoring                                          */
/* ------------------------------------------------------------------ */

const WRITING_DISCIPLINES: Discipline[] = ["literature", "poetry", "fiction", "nonfiction"];

export function classify(input: {
  opportunityKind?: OpportunityKind | null;
  sourceKind?: SourceKind | null;
  disciplines?: Discipline[] | null;
}): FocusKind {
  const { opportunityKind, sourceKind } = input;
  if (opportunityKind === "festival" || sourceKind === "festival" || sourceKind === "market") {
    return "festival";
  }
  if (opportunityKind === "residency" || sourceKind === "residency") return "residency";
  if (opportunityKind === "publication" || sourceKind === "publisher") return "writing";
  const disciplines = input.disciplines ?? [];
  if (
    opportunityKind === "open_call" &&
    disciplines.length > 0 &&
    disciplines.every((d) => WRITING_DISCIPLINES.includes(d))
  ) {
    return "writing";
  }
  return "funding";
}

export function daysUntil(date: Date | null, now: Date): number | null {
  if (!date) return null;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOfDay(date) - startOfDay(now)) / DAY);
}

/** How pressing a deadline is, 0–100. A missing date is "some time", not "never". */
export function urgency(daysLeft: number | null): number {
  if (daysLeft == null) return 15;
  if (daysLeft <= 1) return 100;
  return Math.max(8, Math.round(95 - daysLeft * 1.3));
}

function deadlineReason(daysLeft: number | null): string {
  if (daysLeft == null) return "No closing date on file";
  if (daysLeft <= 0) return "Closes today";
  if (daysLeft === 1) return "Closes tomorrow";
  if (daysLeft <= 14) return `Closes in ${daysLeft} days`;
  if (daysLeft <= 60) return `Closes in ${Math.round(daysLeft / 7)} weeks`;
  return `Closes in about ${Math.round(daysLeft / 30)} months — early is fine`;
}

const KIND_BOOST: Record<FocusKind, number> = {
  festival: 10,
  residency: 10,
  writing: 10,
  funding: 0,
  jobs: 0,
  event: 0,
};

function requirementStep(kind: RequirementKind, label: string, wordLimit: number | null): FocusStep {
  const limit = wordLimit ? ` (${wordLimit} words)` : "";
  switch (kind) {
    case "form_field":
      return {
        verb: `Write: ${label}${limit}`,
        detail: "A rough first version is enough. Paste it into the checklist, then tick it off here.",
        minutes: 25,
      };
    case "signature":
      return {
        verb: `Sign: ${label}`,
        detail: "Find the form, sign it, save the signed copy with the project files.",
        minutes: 10,
      };
    case "fee":
      return {
        verb: `Sort the fee: ${label}`,
        detail: "Check the amount and how it is paid. Pay it on their site when you submit.",
        minutes: 5,
      };
    case "reference":
      return {
        verb: `Ask for: ${label}`,
        detail: "Send the request now; the waiting is theirs, not yours. Tick it when it is asked for.",
        minutes: 10,
      };
    case "document":
      return {
        verb: `Get ready: ${label}`,
        detail: "Find the latest version, check it fits their rules, and attach it on the checklist.",
        minutes: 15,
      };
    default:
      return {
        verb: label,
        detail: "Do just this item, then tick it off.",
        minutes: 15,
      };
  }
}

/* ------------------------------------------------------------------ */
/* Hidden subjects                                                     */
/* ------------------------------------------------------------------ */

/** Keys (`type:id`) that a snooze still covers or a dismissal removed. */
function hiddenKeys(now: Date): Set<string> {
  const rows = getDb()
    .select()
    .from(focusLog)
    .where(inArray(focusLog.action, ["snoozed", "dismissed"]))
    .orderBy(asc(focusLog.createdAt))
    .all();

  // Latest decision per subject wins.
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) latest.set(`${row.subjectType}:${row.subjectId}`, row);

  const hidden = new Set<string>();
  for (const [key, row] of latest) {
    if (row.until == null || row.until.getTime() > now.getTime()) hidden.add(key);
  }
  return hidden;
}

/* ------------------------------------------------------------------ */
/* The queue                                                           */
/* ------------------------------------------------------------------ */

const ACTIVE_APPLICATION = ["draft", "gathering_docs", "ready"] as const;

export function focusQueue(now = new Date(), kinds: FocusKind[] = focusKinds()): FocusItem[] {
  const db = getDb();
  const hidden = hiddenKeys(now);
  const enabled = new Set(kinds);
  const items: FocusItem[] = [];

  /* 1 · Applications already under way: the next unticked item. */
  const apps = db
    .select({
      application: applications,
      opportunity: opportunities,
      sourceKind: sources.kind,
      sourceName: sources.name,
    })
    .from(applications)
    .leftJoin(opportunities, eq(applications.opportunityId, opportunities.id))
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(inArray(applications.status, [...ACTIVE_APPLICATION]))
    .all();

  const appIds = apps.map((row) => row.application.id);
  const requirements = appIds.length
    ? db
        .select()
        .from(applicationRequirements)
        .where(inArray(applicationRequirements.applicationId, appIds))
        .orderBy(asc(applicationRequirements.position))
        .all()
    : [];

  for (const { application, opportunity, sourceKind, sourceName } of apps) {
    const key = `application:${application.id}`;
    if (hidden.has(key)) continue;

    const kind: FocusKind =
      application.subjectKind === "job"
        ? "jobs"
        : classify({
            opportunityKind: opportunity?.kind,
            sourceKind,
            disciplines: opportunity?.disciplines,
          });
    if (!enabled.has(kind)) continue;

    const closesAt = opportunity?.closesAt ?? application.nextActionAt ?? null;
    const daysLeft = daysUntil(closesAt, now);
    if (daysLeft != null && daysLeft < 0) continue; // the window has gone

    const own = requirements.filter((r) => r.applicationId === application.id);
    const done = own.filter((r) => r.status === "done" || r.status === "not_applicable").length;
    const next = own.find((r) => r.status === "pending" || r.status === "in_progress") ?? null;

    let step: FocusStep;
    if (next) {
      step = requirementStep(next.kind, next.label, next.wordLimit);
    } else if (own.length === 0) {
      step = {
        verb: "List what they ask for",
        detail: "Open the call, and add each thing it needs to the checklist. Then the steps come one at a time.",
        minutes: 15,
      };
    } else {
      step = {
        verb: "Send it",
        detail: "Everything on the checklist is ticked. Submit it on their site, then mark it sent here.",
        minutes: 20,
      };
    }

    const reasons = [deadlineReason(daysLeft)];
    reasons.push(
      own.length > 0
        ? `Already started: ${done} of ${own.length} done`
        : "Already started",
    );
    if (KIND_BOOST[kind] > 0) reasons.push(FOCUS_KIND_SINGULAR[kind]);

    items.push({
      key,
      type: "application",
      id: application.id,
      title: application.title,
      organisation: application.organisation ?? sourceName ?? null,
      kind,
      closesAt,
      daysLeft,
      deadlineNote: opportunity?.deadlineNote ?? null,
      url: application.sourceUrl ?? opportunity?.url ?? null,
      summary: opportunity?.summary ?? null,
      step,
      reasons,
      // Finishing beats starting: work in hand outranks a fresh call at the same distance.
      score: urgency(daysLeft) + KIND_BOOST[kind] + 20,
      progress: { done, total: own.length },
      requirementId: next?.id ?? null,
    });
  }

  /* 2 · Open calls nobody has decided on yet. */
  const takenIds = new Set(
    db
      .select({ id: applications.opportunityId })
      .from(applications)
      .where(isNotNull(applications.opportunityId))
      .all()
      .map((row) => row.id),
  );

  const opps = db
    .select({
      opportunity: opportunities,
      sourceKind: sources.kind,
      sourceName: sources.name,
      sourceDisciplines: sources.disciplines,
      sourceCountry: sources.country,
    })
    .from(opportunities)
    .leftJoin(sources, eq(opportunities.sourceId, sources.id))
    .where(
      and(
        eq(opportunities.archived, false),
        inArray(opportunities.status, ["open", "rolling", "unknown"]),
      ),
    )
    .all();

  const datedSourceIds = new Set<string>();
  const scope = profileScope();
  for (const { opportunity, sourceKind, sourceName, sourceDisciplines, sourceCountry } of opps) {
    const daysLeft = daysUntil(opportunity.closesAt, now);
    if (opportunity.sourceId && daysLeft != null && daysLeft >= 0) {
      datedSourceIds.add(opportunity.sourceId);
    }
    if (takenIds.has(opportunity.id)) continue;
    // Outside the person's art forms or countries (Settings → Your profile).
    const source = opportunity.sourceId ? { disciplines: sourceDisciplines, country: sourceCountry } : null;
    if (!opportunityInScope(scope, opportunity, source)) continue;
    const key = `opportunity:${opportunity.id}`;
    if (hidden.has(key)) continue;
    if (daysLeft != null && daysLeft < 0) continue;
    // An undated call whose status is unknown is a research lead, not an action.
    if (daysLeft == null && opportunity.status === "unknown") continue;

    const kind = classify({
      opportunityKind: opportunity.kind,
      sourceKind,
      disciplines: opportunity.disciplines,
    });
    if (!enabled.has(kind)) continue;

    const reasons = [deadlineReason(daysLeft)];
    if (KIND_BOOST[kind] > 0) reasons.push(FOCUS_KIND_SINGULAR[kind]);
    if (daysLeft != null && daysLeft <= 3) {
      reasons.push("Tight: only worth it if the material is already written");
    }
    reasons.push("Not decided yet");

    items.push({
      key,
      type: "opportunity",
      id: opportunity.id,
      title: opportunity.title,
      organisation: sourceName ?? null,
      kind,
      closesAt: opportunity.closesAt,
      daysLeft,
      deadlineNote: opportunity.deadlineNote,
      url: opportunity.url,
      summary: opportunity.summary,
      step: {
        verb: "Decide: is this one for you?",
        detail:
          "Read the call and who it is for. If yes, start it and the checklist takes over. If not, let it go — that is a decision too.",
        minutes: 10,
      },
      reasons,
      score: urgency(daysLeft) + KIND_BOOST[kind],
      sourceId: opportunity.sourceId,
    });
  }

  /* 2b · Starred jobs and events: starring is the person saying "this one matters". */
  const hiddenTabs: readonly string[] = hiddenSections();
  const appliedJobIds = new Set(
    db
      .select({ id: applications.jobId })
      .from(applications)
      .where(isNotNull(applications.jobId))
      .all()
      .map((row) => row.id),
  );

  if (!hiddenTabs.includes("jobs") && enabled.has("jobs")) {
    const starredJobs = db
      .select()
      .from(jobs)
      .where(and(eq(jobs.starred, true), eq(jobs.archived, false)))
      .all();
    for (const job of starredJobs) {
      const key = `job:${job.id}`;
      if (hidden.has(key) || appliedJobIds.has(job.id)) continue;
      const daysLeft = daysUntil(job.expiresAt, now);
      if (daysLeft != null && daysLeft < 0) continue;
      items.push({
        key,
        type: "job",
        id: job.id,
        title: job.title,
        organisation: job.employer ?? null,
        kind: "jobs",
        closesAt: job.expiresAt,
        daysLeft,
        deadlineNote: null,
        url: job.url,
        summary: job.salaryText ?? null,
        step: {
          verb: "Decide: are you applying for this job?",
          detail:
            "You starred it. Read the advert once more. If yes, start an application and the checklist takes over. If not, let it go.",
          minutes: 10,
        },
        reasons: [deadlineReason(daysLeft), "You starred it", "Not decided yet"],
        score: urgency(daysLeft) + 15,
      });
    }
  }

  if (!hiddenTabs.includes("events")) {
    const starredEvents = db
      .select()
      .from(events)
      .where(and(eq(events.starred, true), eq(events.archived, false), eq(events.dismissed, false)))
      .all();
    for (const event of starredEvents) {
      const key = `event:${event.id}`;
      if (hidden.has(key)) continue;
      const daysLeft = daysUntil(event.startsAt, now);
      if (daysLeft != null && daysLeft < 0) continue;
      const when =
        daysLeft == null ? "No date on file" : daysLeft <= 0 ? "Today" : daysLeft === 1 ? "Tomorrow" : `In ${daysLeft} days`;
      items.push({
        key,
        type: "event",
        id: event.id,
        title: event.title,
        organisation: event.venue ?? null,
        kind: "event",
        closesAt: event.startsAt,
        daysLeft,
        deadlineNote: event.dateText,
        url: event.url,
        summary: event.summary,
        step: {
          verb: "Make a plan to go",
          detail:
            "You starred it. Check the time and the price, book if you need to, and tell whoever is coming. Then tick it off.",
          minutes: 5,
        },
        reasons: [when, "You starred it"],
        score: urgency(daysLeft) + 10,
      });
    }
  }

  /* 3 · Festivals, residencies and publishers with no deadline on file. */
  const leads = db
    .select()
    .from(sources)
    .where(
      and(
        eq(sources.enabled, true),
        inArray(sources.kind, ["festival", "residency", "publisher", "market"]),
      ),
    )
    .all();

  for (const source of leads) {
    if (datedSourceIds.has(source.id)) continue;
    if (!sourceInScope(scope, source)) continue;
    const key = `source:${source.id}`;
    if (hidden.has(key)) continue;
    const kind = classify({ sourceKind: source.kind });
    if (!enabled.has(kind)) continue;

    items.push({
      key,
      type: "source",
      id: source.id,
      title: source.name,
      organisation: null,
      kind,
      closesAt: null,
      daysLeft: null,
      deadlineNote: null,
      url: source.url,
      summary: source.description ?? source.notes ?? null,
      step: {
        verb: "Find their next deadline",
        detail:
          "Open their site and look for submissions or calls. Note the closing date below, so it can come back to you in time.",
        minutes: 5,
      },
      reasons: [
        "No upcoming deadline on file",
        FOCUS_KIND_SINGULAR[kind],
        "Knowing the date early is what makes it doable",
      ],
      score: 12 + KIND_BOOST[kind],
      sourceId: source.id,
    });
  }

  // Highest score first; ties go to the sooner deadline, then the title.
  return items.sort(
    (a, b) =>
      b.score - a.score ||
      (a.closesAt?.getTime() ?? Infinity) - (b.closesAt?.getTime() ?? Infinity) ||
      a.title.localeCompare(b.title),
  );
}

/* ------------------------------------------------------------------ */
/* Writes                                                              */
/* ------------------------------------------------------------------ */

export function logFocus(input: {
  subjectType: FocusSubjectType;
  subjectId: string;
  action: FocusAction;
  until?: Date | null;
  label?: string | null;
}): void {
  getDb()
    .insert(focusLog)
    .values({
      id: crypto.randomUUID(),
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      action: input.action,
      until: input.until ?? null,
      label: input.label ?? null,
      createdAt: new Date(),
    })
    .run();
}

/** Hide a suggestion for `days` days. */
export function snooze(subjectType: FocusSubjectType, subjectId: string, days: number, now = new Date()): void {
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 6, 0, 0);
  logFocus({ subjectType, subjectId, action: "snoozed", until, label: `Not now: back in ${days} days` });
}

/**
 * "Not for me". A call goes to the bin (restorable from Research); a source is
 * left alone for four months; an application is marked withdrawn (its status
 * can be changed back on the Apply page).
 */
export function dismiss(subjectType: FocusSubjectType, subjectId: string, now = new Date()): void {
  const db = getDb();
  if (subjectType === "opportunity") {
    db.update(opportunities)
      .set({ archived: true, updatedAt: now })
      .where(eq(opportunities.id, subjectId))
      .run();
    // No log row: the bin flag alone hides it, so restoring it from Research brings it back.
  } else if (subjectType === "job") {
    // Un-starring takes it off the list; starring it again brings it back.
    db.update(jobs).set({ starred: false, updatedAt: now }).where(eq(jobs.id, subjectId)).run();
  } else if (subjectType === "event") {
    db.update(events).set({ starred: false, updatedAt: now }).where(eq(events.id, subjectId)).run();
  } else if (subjectType === "application") {
    db.update(applications)
      .set({ status: "withdrawn", updatedAt: now })
      .where(eq(applications.id, subjectId))
      .run();
    // Likewise: the status hides it, and changing it back on Apply brings it back.
  } else {
    logFocus({
      subjectType,
      subjectId,
      action: "dismissed",
      until: new Date(now.getTime() + 120 * DAY),
      label: "Skip this season",
    });
  }
}

/** Ticks one checklist item from Focus. */
export function completeRequirement(applicationId: string, requirementId: string): void {
  const db = getDb();
  const requirement = db
    .select()
    .from(applicationRequirements)
    .where(
      and(
        eq(applicationRequirements.id, requirementId),
        eq(applicationRequirements.applicationId, applicationId),
      ),
    )
    .get();
  if (!requirement) return;

  db.update(applicationRequirements)
    .set({ status: "done" })
    .where(eq(applicationRequirements.id, requirementId))
    .run();
  db.update(applications)
    .set({ status: "gathering_docs", updatedAt: new Date() })
    .where(and(eq(applications.id, applicationId), eq(applications.status, "draft")))
    .run();
  logFocus({
    subjectType: "application",
    subjectId: applicationId,
    action: "done",
    label: `Ticked: ${requirement.label}`,
  });
}

/** "I sent it": the same as choosing Submitted on the Apply page, snapshot included. */
export function markSent(applicationId: string): void {
  const now = new Date();
  getDb()
    .update(applications)
    .set({ status: "submitted", submittedAt: now, updatedAt: now })
    .where(eq(applications.id, applicationId))
    .run();
  takeSnapshot(applicationId, "Taken automatically when marked sent from Focus");
  logFocus({ subjectType: "application", subjectId: applicationId, action: "done", label: "Sent" });
}

/**
 * Files a closing date found by hand for a festival, residency or publisher.
 * Returns the new opportunity's id, or null if the input was not usable.
 */
export function addDeadlineForSource(input: {
  sourceId: string;
  closesOn: string;
  title?: string;
  url?: string;
}): string | null {
  const db = getDb();
  const source = db.select().from(sources).where(eq(sources.id, input.sourceId)).get();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.closesOn.trim());
  if (!source || !match) return null;

  const closesAt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 0);
  if (Number.isNaN(closesAt.getTime())) return null;

  const kind: OpportunityKind =
    source.kind === "festival" || source.kind === "market"
      ? "festival"
      : source.kind === "residency"
        ? "residency"
        : source.kind === "publisher"
          ? "publication"
          : "open_call";

  const id = crypto.randomUUID();
  const now = new Date();
  db.insert(opportunities)
    .values({
      id,
      sourceId: source.id,
      title: input.title?.trim() || `${source.name}: next call`,
      kind,
      disciplines: source.disciplines,
      url: input.url?.trim() || source.url,
      status: "open",
      closesAt,
      deadlineNote: "Entered by hand from Focus",
      confidence: 0.7,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  logFocus({
    subjectType: "source",
    subjectId: source.id,
    action: "done",
    label: `Found the deadline: ${input.closesOn}`,
  });
  return id;
}

/** Steps done since local midnight — the small win counter. */
export function movedToday(now = new Date()): number {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return getDb()
    .select({ id: focusLog.id })
    .from(focusLog)
    .where(and(eq(focusLog.action, "done"), gte(focusLog.createdAt, midnight)))
    .all().length;
}

/* ------------------------------------------------------------------ */
/* Daily nudge                                                         */
/* ------------------------------------------------------------------ */

const NUDGE_TIME_KEY = "focus.nudge_time";
const NUDGE_SENT_KEY = "focus.nudge_last_sent";
export const DEFAULT_NUDGE_TIME = "09:30";

/** "HH:MM" local time for the daily nudge, or "off". */
export function nudgeTime(): string {
  const value = getSetting(NUDGE_TIME_KEY, DEFAULT_NUDGE_TIME).trim();
  return value === "off" || /^\d{2}:\d{2}$/.test(value) ? value : DEFAULT_NUDGE_TIME;
}

export function setNudgeTime(value: string): void {
  const clean = value.trim();
  setSetting(NUDGE_TIME_KEY, clean === "off" || /^\d{2}:\d{2}$/.test(clean) ? clean : DEFAULT_NUDGE_TIME);
}

function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The banner text for one suggestion, kept short enough for a Mac notification. */
export function nudgeText(item: FocusItem): { title: string; body: string } {
  const when =
    item.daysLeft == null
      ? ""
      : item.daysLeft <= 0
        ? " Closes today."
        : item.daysLeft === 1
          ? " Closes tomorrow."
          : ` ${item.daysLeft} days left.`;
  return { title: "Your one thing today", body: `${item.step.verb} · ${item.title}.${when}` };
}

/**
 * Once a day, at or after the chosen time, puts the top Focus suggestion in
 * Notifications and raises a Mac banner. A laptop asleep at that time gets it on
 * waking. Returns what happened, for the scheduler's status line.
 */
export function sendDailyNudge(
  notifyFn: (input: { title: string; body: string }) => void,
  now = new Date(),
): string {
  const time = nudgeTime();
  if (time === "off") return "off in settings";

  const [hours, minutes] = time.split(":").map(Number);
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (now < due) return `waiting for ${time}`;

  const today = localDay(now);
  if (getSetting(NUDGE_SENT_KEY, "") === today) return "already sent today";

  setSetting(NUDGE_SENT_KEY, today);
  const top = focusQueue(now)[0];
  if (!top) return "nothing to suggest";

  notifyFn(nudgeText(top));
  return `sent: ${top.title}`;
}
