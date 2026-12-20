import { execFile } from "node:child_process";

import { and, inArray, isNull } from "drizzle-orm";

import { getDb } from "./db";
import { notifications, type NotificationKind } from "./db/schema";
import { getSetting, setSetting } from "./settings";

export type NotifyInput = {
  kind: NotificationKind;
  title: string;
  body?: string;
  url?: string;
  entityType?: string;
  entityId?: string;
  /** Suppress the macOS banner for this one (used for bulk imports). */
  silent?: boolean;
};

/**
 * Writes a notification to Notifications. With Mac notifications on, it also
 * joins the queue for the next grouped one (see flushDesktopNotifications).
 */
export function notify(input: NotifyInput): void {
  const now = new Date();
  const id = crypto.randomUUID();
  getDb()
    .insert(notifications)
    .values({
      id,
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
      url: input.url ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      createdAt: now,
    })
    .run();

  if (!input.silent && desktopEnabled()) {
    setSetting(PENDING_KEY, JSON.stringify([...pending(), { id, at: now.getTime() }]));
  }
}

const PENDING_KEY = "notifications.pending";
const SENT_KEY = "notifications.last_sent_at";
const SETTLE_MS = 2 * 60_000;
const HOUR_MS = 60 * 60_000;
/** The once-a-day notification goes at the first check from this hour on. */
const DAILY_HOUR = 9;

type Pending = { id: string; at: number };

/** Off unless the person turns it on in Settings → Notifications. */
function desktopEnabled(): boolean {
  return getSetting("notifications.desktop", "false") === "true";
}

function pending(): Pending[] {
  try {
    const value = JSON.parse(getSetting(PENDING_KEY, "[]"));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/**
 * Sends what is queued as a single Mac notification: at most one an hour, or one
 * a day. Waits two minutes first so that one background check lands together.
 * Anything already read in the app is left out. Called every minute.
 */
export function flushDesktopNotifications(
  now: Date = new Date(),
  send: (title: string, body: string) => void = desktopNotify,
): void {
  const queue = pending();
  if (queue.length === 0) return;
  if (!desktopEnabled()) {
    setSetting(PENDING_KEY, "[]");
    return;
  }
  if (now.getTime() - queue[0].at < SETTLE_MS) return;

  const last = Number(getSetting(SENT_KEY, "0"));
  if (getSetting("notifications.frequency", "hourly") === "daily") {
    if (now.getHours() < DAILY_HOUR || new Date(last).toDateString() === now.toDateString()) return;
  } else if (now.getTime() - last < HOUR_MS) {
    return;
  }

  const unread = getDb()
    .select({ title: notifications.title, body: notifications.body })
    .from(notifications)
    .where(and(inArray(notifications.id, queue.map((item) => item.id)), isNull(notifications.readAt)))
    .all();
  setSetting(PENDING_KEY, "[]");
  if (unread.length === 0) return;
  setSetting(SENT_KEY, String(now.getTime()));

  if (unread.length === 1) {
    send(unread[0].title, unread[0].body ?? "");
  } else {
    const rest = unread.length - 3;
    const titles = unread.slice(0, 3).map((item) => item.title).join(" · ");
    send(`${unread.length} new notifications`, rest > 0 ? `${titles} · and ${rest} more` : titles);
  }
}

/**
 * Native macOS notification. Fire-and-forget: a missing permission or a
 * non-macOS host must never break a scheduled job.
 */
function desktopNotify(title: string, body: string): void {
  if (process.platform !== "darwin") return;

  const escape = (value: string) => value.replace(/[\\"]/g, "").replace(/\n+/g, " ").slice(0, 220);
  const script = `display notification "${escape(body)}" with title "Total Submission" subtitle "${escape(title)}"`;

  execFile("/usr/bin/osascript", ["-e", script], () => {
    // Ignore failures: notifications are best-effort.
  });
}
