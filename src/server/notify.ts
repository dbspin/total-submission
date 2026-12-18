import { execFile } from "node:child_process";

import { getDb } from "./db";
import { notifications, type NotificationKind } from "./db/schema";
import { getSetting } from "./settings";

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

/** Writes a notification to Notifications and, on macOS, raises a banner. */
export function notify(input: NotifyInput): void {
  const now = new Date();
  getDb()
    .insert(notifications)
    .values({
      id: crypto.randomUUID(),
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
      url: input.url ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      createdAt: now,
    })
    .run();

  if (!input.silent) {
    desktopNotify(input.title, input.body ?? "");
  }
}

/**
 * Native macOS notification. Fire-and-forget: a missing permission or a
 * non-macOS host must never break a scheduled job.
 */
export function desktopNotify(title: string, body: string): void {
  if (process.platform !== "darwin") return;
  if (getSetting("notifications.desktop", "true") === "false") return;

  const escape = (value: string) => value.replace(/[\\"]/g, "").replace(/\n+/g, " ").slice(0, 220);
  const script = `display notification "${escape(body)}" with title "Total Submission" subtitle "${escape(title)}"`;

  execFile("/usr/bin/osascript", ["-e", script], () => {
    // Ignore failures: notifications are best-effort.
  });
}
