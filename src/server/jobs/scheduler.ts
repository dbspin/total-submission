import { eq } from "drizzle-orm";

import { getDb } from "../db";
import { jobState } from "../db/schema";
import { refreshAllSources } from "../scrapers/run";
import { archiveStaleJobs, sendJobDigest } from "./maintenance";
import { rescoreAllJobs } from "./match";
import { refreshAllJobBoards } from "./run";
import { getSetting } from "../settings";
import { backupDatabase } from "./backup";
import { isBackupBusy, lastBackupAt, startBackup } from "../backup/full";
import { archivePastEvents, refreshAllEventSources } from "../events/run";
import { sweepDeadlines, sweepApplications } from "./deadline-sweep";
import { runSyncInBackground } from "../sync/engine";
import { syncAllSpaces } from "../shared/space";
import { peerTick } from "../shared/peer";
import { sweepTodoReminders } from "../todo/service";
import { sendDailyNudge } from "../focus/service";
import { flushDesktopNotifications, notify } from "../notify";

type JobDefinition = {
  name: string;
  label: string;
  everyMs: number;
  run: () => Promise<string>;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const JOBS: JobDefinition[] = [
  {
    name: "sources",
    label: "Check funding sources",
    everyMs: 6 * HOUR,
    run: async () => {
      const results = await refreshAllSources();
      if (results.length === 0) return "no connected sources";
      const created = results.reduce((sum, result) => sum + result.created, 0);
      const failures = results.filter((result) => result.status === "error").length;
      return `${results.length} sources checked, ${created} new${failures ? `, ${failures} failed` : ""}`;
    },
  },
  {
    name: "deadlines",
    label: "Sweep deadlines",
    everyMs: HOUR,
    run: async () => {
      const { created, checked } = sweepDeadlines();
      const apps = sweepApplications();
      return `${checked} upcoming, ${created} reminders raised · ${apps.checked} applications, ${apps.created} reminders`;
    },
  },
  {
    name: "todo-reminders",
    label: "Raise due Planning reminders",
    everyMs: MINUTE,
    run: async () => `${sweepTodoReminders().created} reminders raised`,
  },
  {
    name: "jobs",
    label: "Check job boards",
    everyMs: 3 * HOUR,
    run: async () => {
      if (getSetting("jobs.enabled", "true") === "false") return "disabled in settings";
      const results = await refreshAllJobBoards();
      const ranked = rescoreAllJobs();
      const archived = archiveStaleJobs();
      const digest = sendJobDigest();
      const created = results.reduce((sum, result) => sum + result.created, 0);
      return `${results.length} boards, ${created} new, ${ranked.matched} matching, ${archived} archived, digest: ${digest}`;
    },
  },
  {
    name: "events",
    label: "Check Dublin and Berlin listings",
    everyMs: 12 * HOUR,
    run: async () => {
      if (getSetting("events.enabled", "true") === "false") return "disabled in settings";
      const results = await refreshAllEventSources();
      const archived = archivePastEvents();
      const created = results.reduce((sum, result) => sum + result.created, 0);
      const failures = results.filter((result) => result.status === "error").length;
      return `${results.length} listings, ${created} new, ${archived} finished${failures ? `, ${failures} failed` : ""}`;
    },
  },
  {
    name: "sync",
    label: "Sync with other computers",
    everyMs: 5 * MINUTE,
    run: async () => {
      const result = await runSyncInBackground();
      if (!result.ok) throw new Error(result.message);
      return result.message;
    },
  },
  {
    name: "shared-direct",
    label: "Keep direct connections to shared projects up",
    everyMs: MINUTE,
    run: async () => {
      peerTick();
      return "ok";
    },
  },
  {
    name: "shared-sync",
    label: "Sync shared projects",
    everyMs: 2 * MINUTE,
    run: async () => {
      const result = syncAllSpaces();
      if (!result.ok) throw new Error(result.message);
      return result.message;
    },
  },
  {
    // Checks often but sends once a day, at the time set on the Focus page.
    name: "focus-nudge",
    label: "Daily Focus nudge",
    everyMs: 10 * MINUTE,
    run: async () =>
      sendDailyNudge(({ title, body }) =>
        notify({ kind: "info", title, body, url: "/focus", entityType: "focus" }),
      ),
  },
  {
    name: "backup",
    label: "Back up database",
    everyMs: 24 * HOUR,
    run: async () => {
      const file = backupDatabase();
      return `snapshot ${file.split("/").pop()}`;
    },
  },
  {
    name: "full-backup",
    label: "Weekly full backup",
    everyMs: 6 * HOUR,
    run: async () => {
      if (getSetting("backup.auto", "false") !== "true") return "off in settings";
      const last = lastBackupAt();
      if (last && Date.now() - last.getTime() < 7 * 24 * HOUR - HOUR) return "not due yet";
      const { started, done } = startBackup({ automatic: true });
      if (!started) return "already running";
      const result = await done;
      if (result.state === "error") throw new Error(result.message);
      return result.message;
    },
  },
];

/** The job-check interval is configurable, so it is read at decision time. */
function intervalFor(job: JobDefinition): number {
  if (job.name === "jobs") {
    const hours = Number(getSetting("jobs.check_interval_hours", "3")) || 3;
    return Math.max(1, hours) * HOUR;
  }
  return job.everyMs;
}

const running = new Set<string>();

function lastRun(name: string): { at: Date | null; status: string | null } {
  const row = getDb().select().from(jobState).where(eq(jobState.name, name)).get();
  return { at: row?.lastRunAt ?? null, status: row?.lastStatus ?? null };
}

function recordRun(name: string, status: "ok" | "error", error?: string): void {
  const db = getDb();
  const now = new Date();
  db.insert(jobState)
    .values({ name, lastRunAt: now, lastStatus: status, lastError: error ?? null })
    .onConflictDoUpdate({
      target: jobState.name,
      set: { lastRunAt: now, lastStatus: status, lastError: error ?? null },
    })
    .run();
}

export async function runJob(name: string): Promise<{ ok: boolean; summary: string }> {
  const job = JOBS.find((candidate) => candidate.name === name);
  if (!job) return { ok: false, summary: `unknown job ${name}` };
  if (running.has(name)) return { ok: false, summary: "already running" };

  running.add(name);
  try {
    const summary = await job.run();
    recordRun(name, "ok");
    return { ok: true, summary };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    recordRun(name, "error", message);
    console.error(`[jobs] ${name} failed: ${message}`);
    return { ok: false, summary: message };
  } finally {
    running.delete(name);
  }
}

/** True when a job has never run, or its interval has elapsed. */
function isDue(job: JobDefinition, now: Date): boolean {
  const { at } = lastRun(job.name);
  if (!at) return true;
  return now.getTime() - at.getTime() >= intervalFor(job);
}

/**
 * Starts the in-process scheduler.
 *
 * A laptop sleeps, so cron alone would silently skip a 06:00 run. Instead we
 * tick every minute and ask "is this job overdue?" — a missed window is caught
 * up on the first tick after wake, and `job_state` survives restarts.
 */
export function startScheduler(): void {
  const globalForScheduler = globalThis as unknown as { __totalSubmissionScheduler?: boolean };
  if (globalForScheduler.__totalSubmissionScheduler) return;
  globalForScheduler.__totalSubmissionScheduler = true;

  const tick = () => {
    if (isBackupBusy()) return; // a restore swaps the database; wait for it
    const now = new Date();
    for (const job of JOBS) {
      if (!isDue(job, now)) continue;
      void runJob(job.name);
    }
    try {
      flushDesktopNotifications(now);
    } catch (error) {
      console.error(`[notify] ${error instanceof Error ? error.message : error}`);
    }
  };

  // Stored postings are re-ranked on boot, so an update to the matching rules
  // shows at once instead of at the next board check.
  try {
    rescoreAllJobs();
  } catch (error) {
    console.error(`[jobs] re-ranking failed: ${error instanceof Error ? error.message : error}`);
  }

  // Catch up immediately on boot, then poll. Polling is a few indexed reads.
  setTimeout(tick, 2_000);
  const timer = setInterval(tick, MINUTE);
  timer.unref?.();

  console.log("[jobs] scheduler started");
}

export function schedulerStatus(): Array<{
  name: string;
  label: string;
  everyMs: number;
  lastRunAt: Date | null;
  lastStatus: string | null;
}> {
  return JOBS.map((job) => ({
    name: job.name,
    label: job.label,
    everyMs: job.everyMs,
    lastRunAt: lastRun(job.name).at,
    lastStatus: lastRun(job.name).status,
  }));
}
