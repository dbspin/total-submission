/**
 * Smoke test for Focus mode: the queue order, snoozes, starting a call,
 * ticking steps, marking sent, and filing a deadline for a festival.
 *
 * Runs against a throwaway database so it cannot touch real data:
 *
 *   npm run smoke:focus
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "ts-focus-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DB = join(dir, "app.db");

const { eq } = await import("drizzle-orm");
const { closeDb, getDb } = await import("../src/server/db");
const { applicationRequirements, applications, events, jobs, opportunities, sources } = await import(
  "../src/server/db/schema"
);
const { createApplicationFromOpportunity } = await import("../src/server/applications/service");
const focus = await import("../src/server/focus/service");

function check(condition: unknown, message: string): void {
  if (!condition) {
    console.error("FAIL:", message);
    process.exitCode = 1;
    throw new Error(message);
  }
  console.log("ok:", message);
}

try {
  const db = getDb();
  const now = new Date();
  const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000);

  const festival = db.select().from(sources).where(eq(sources.kind, "festival")).get();
  check(festival, "seed has a festival source");

  const add = (id: string, title: string, closesAt: Date | null, kind: "festival" | "scheme" | "residency") =>
    db
      .insert(opportunities)
      .values({ id, title, kind, status: "open", closesAt, url: `https://example.org/${id}` })
      .run();

  add("far-scheme", "A scheme closing in two months", inDays(60), "scheme");
  add("near-festival", "A festival closing in five days", inDays(5), "festival");
  add("gone", "A call that closed last week", inDays(-7), "residency");

  let queue = focus.focusQueue(now);
  check(queue[0]?.key === "opportunity:near-festival", "the nearest festival comes first");
  check(!queue.some((item) => item.id === "gone"), "closed calls are not suggested");
  check(queue.some((item) => item.type === "source"), "undated festivals become 'find the deadline' steps");

  focus.snooze("opportunity", "near-festival", 1, now);
  queue = focus.focusQueue(now);
  check(queue[0]?.key !== "opportunity:near-festival", "a snoozed item steps aside");
  queue = focus.focusQueue(inDays(2));
  check(queue.some((item) => item.key === "opportunity:near-festival"), "and comes back after the snooze");

  // Start the far scheme: it should now outrank an untouched call at the same distance.
  const appId = createApplicationFromOpportunity("far-scheme");
  check(appId, "application created");
  queue = focus.focusQueue(now);
  const started = queue.find((item) => item.key === `application:${appId}`);
  check(started && !queue.some((item) => item.key === "opportunity:far-scheme"), "a started call shows as its application");
  check(started?.requirementId, "the application offers its first checklist item");

  const total = db
    .select()
    .from(applicationRequirements)
    .where(eq(applicationRequirements.applicationId, appId!))
    .all().length;
  for (let i = 0; i < total; i++) {
    const item = focus.focusQueue(now).find((entry) => entry.key === `application:${appId}`);
    if (!item?.requirementId) break;
    focus.completeRequirement(appId!, item.requirementId);
  }
  const finished = focus.focusQueue(now).find((entry) => entry.key === `application:${appId}`);
  check(finished?.step.verb === "Send it", "with the checklist ticked, the step is to send it");

  focus.markSent(appId!);
  const sent = db.select().from(applications).where(eq(applications.id, appId!)).get();
  check(sent?.status === "submitted", "marking sent sets the status");
  check(!focus.focusQueue(now).some((item) => item.key === `application:${appId}`), "a sent application leaves the queue");
  check(focus.movedToday(now) === total + 1, `moved-today counts every tick and the send (${total + 1})`);

  // Filing a deadline for the festival replaces the 'find it' step with the call itself.
  const oppId = focus.addDeadlineForSource({
    sourceId: festival!.id,
    closesOn: inDays(20).toISOString().slice(0, 10),
  });
  check(oppId, "deadline filed");
  queue = focus.focusQueue(now);
  check(!queue.some((item) => item.key === `source:${festival!.id}`), "the festival no longer asks for its deadline");
  check(queue.some((item) => item.key === `opportunity:${oppId}`), "its call is suggested instead");

  focus.dismiss("opportunity", oppId!, now);
  check(!focus.focusQueue(now).some((item) => item.key === `opportunity:${oppId}`), "'not for me' removes it");

  // Daily nudge: not before the set time, once a day after it, never when off.
  const nudges: string[] = [];
  const record = ({ body }: { title: string; body: string }) => nudges.push(body);
  const at = (h: number, m: number, plusDays = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + plusDays, h, m);
  focus.setNudgeTime("09:30");
  check(focus.sendDailyNudge(record, at(8, 0)).startsWith("waiting"), "no nudge before the set time");
  check(focus.sendDailyNudge(record, at(9, 45)).startsWith("sent"), "a nudge after the set time");
  check(focus.sendDailyNudge(record, at(15, 0)) === "already sent today", "only one nudge a day");
  check(focus.sendDailyNudge(record, at(10, 0, 1)).startsWith("sent"), "and one again the next day");
  check(nudges.length === 2 && nudges[0].includes(focus.focusQueue(at(9, 45))[0].title), "the nudge names the top suggestion");
  focus.setNudgeTime("off");
  check(focus.sendDailyNudge(record, at(10, 0, 2)) === "off in settings", "no nudge when switched off");

  // Starred jobs and events feed Focus; taking the star off removes them.
  focus.setFocusKinds([...focus.FOCUS_KINDS]);
  db.insert(jobs)
    .values({ id: "star-job", title: "Starred job", url: "https://example.org/job", fingerprint: "star-job", starred: true })
    .run();
  db.insert(events)
    .values({
      id: "star-event",
      title: "Starred event",
      url: "https://example.org/event",
      fingerprint: "star-event",
      city: "dublin",
      startsAt: inDays(3),
      starred: true,
    })
    .run();
  let keys = focus.focusQueue(now).map((item) => item.key);
  check(keys.includes("job:star-job"), "a starred job is offered");
  check(keys.includes("event:star-event"), "a starred event is offered");
  focus.snooze("event", "star-event", 3, now);
  check(!focus.focusQueue(now).some((item) => item.key === "event:star-event"), "a snoozed event is hidden");
  focus.dismiss("job", "star-job", now);
  keys = focus.focusQueue(now).map((item) => item.key);
  check(!keys.includes("job:star-job"), "'not for me' un-stars a job");

  focus.setFocusKinds(["funding"]);
  check(focus.focusQueue(now).every((item) => item.kind === "funding"), "the kinds filter applies");

  console.log("focus smoke passed");
} finally {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
}
