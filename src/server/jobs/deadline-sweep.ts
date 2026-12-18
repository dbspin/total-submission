import { and, eq, gte, isNotNull } from "drizzle-orm";

import { getDb } from "../db";
import { applicationRequirements, applications, notifications, opportunities } from "../db/schema";
import { notify } from "../notify";
import { getSetting, setSetting } from "../settings";

/**
 * Reminder sweep — pure SQL plus one insert per reminder. No network, no AI.
 *
 * Each deadline gets exactly one reminder per threshold it crosses
 * (e.g. a 12-day-away deadline gets the 14-day reminder, not 30, 14 and 7).
 */
export function sweepDeadlines(now: Date = new Date()): { created: number; checked: number } {
  const days = getSetting("deadline.reminder_days", "30,14,7,3,1")
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);

  if (days.length === 0) return { created: 0, checked: 0 };

  const db = getDb();
  const horizon = new Date(now.getTime() + Math.max(...days) * 86_400_000);

  const closing = db
    .select()
    .from(opportunities)
    .where(
      and(
        isNotNull(opportunities.closesAt),
        eq(opportunities.status, "open"),
        eq(opportunities.archived, false),
        gte(opportunities.closesAt, now),
      ),
    )
    .all()
    .filter((row) => row.closesAt && row.closesAt <= horizon);

  let created = 0;

  for (const opportunity of closing) {
    const closesAt = opportunity.closesAt;
    if (!closesAt) continue;

    const daysLeft = Math.ceil((closesAt.getTime() - now.getTime()) / 86_400_000);
    // The tightest threshold that still covers the deadline.
    const bucket = days.find((threshold) => daysLeft <= threshold);
    if (bucket === undefined) continue;

    const entityId = `${opportunity.id}:${bucket}`;
    const exists = db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(eq(notifications.kind, "deadline_soon"), eq(notifications.entityId, entityId)),
      )
      .get();
    if (exists) continue;

    notify({
      kind: "deadline_soon",
      title:
        daysLeft <= 1
          ? `${opportunity.title} closes today`
          : `${opportunity.title} closes in ${daysLeft} days`,
      body: opportunity.deadlineNote
        ? `Deadline: ${opportunity.deadlineNote}.`
        : "Deadline taken from the funder's listing.",
      url: `/research/opportunities/${opportunity.id}`,
      entityType: "opportunity",
      entityId,
    });
    created += 1;
  }

  setSetting("deadline.last_sweep_at", now.toISOString());
  return { created, checked: closing.length };
}

/**
 * Checklist reminders for applications actually in progress.
 *
 * Same thresholds as deadlines, but the message carries the checklist state —
 * "closes in 2 days, 3 of 6 done" is the sentence that gets a form finished.
 */
export function sweepApplications(now: Date = new Date()): { created: number; checked: number } {
  const days = getSetting("deadline.reminder_days", "30,14,7,3,1")
    .split(",")
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => a - b);

  if (days.length === 0) return { created: 0, checked: 0 };

  const db = getDb();
  const horizon = new Date(now.getTime() + Math.max(...days) * 86_400_000);
  const settled = new Set(["submitted", "under_review", "awarded", "rejected", "withdrawn"]);

  const rows = db
    .select()
    .from(applications)
    .where(and(isNotNull(applications.nextActionAt), gte(applications.nextActionAt, now)))
    .all()
    .filter(
      (row) =>
        row.nextActionAt !== null && row.nextActionAt <= horizon && !settled.has(row.status),
    );

  let created = 0;

  for (const application of rows) {
    const dueAt = application.nextActionAt;
    if (!dueAt) continue;

    const daysLeft = Math.ceil((dueAt.getTime() - now.getTime()) / 86_400_000);
    const bucket = days.find((threshold) => daysLeft <= threshold);
    if (bucket === undefined) continue;

    const entityId = `app:${application.id}:${bucket}`;
    const exists = db
      .select({ id: notifications.id })
      .from(notifications)
      .where(
        and(eq(notifications.kind, "deadline_soon"), eq(notifications.entityId, entityId)),
      )
      .get();
    if (exists) continue;

    const checklist = db
      .select()
      .from(applicationRequirements)
      .where(eq(applicationRequirements.applicationId, application.id))
      .all();
    const done = checklist.filter((item) => item.status === "done").length;

    notify({
      kind: "deadline_soon",
      title:
        daysLeft <= 1
          ? `${application.title} is due today`
          : `${application.title} closes in ${daysLeft} days`,
      body: `${done} of ${checklist.length} checklist items done.`,
      url: `/apply/${application.id}`,
      entityType: "application",
      entityId,
    });
    created += 1;
  }

  return { created, checked: rows.length };
}
