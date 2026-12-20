import { and, eq, gte, isNotNull, isNull, sql } from "drizzle-orm";

import { getDb } from "@/server/db";
import { dbPath } from "@/server/db/paths";
import { notifications, opportunities, sources } from "@/server/db/schema";
import { getSetting } from "@/server/settings";
import { hasSecret, secretSource } from "@/server/secrets";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    db.select({ one: sql<number>`1` }).from(sources).limit(1).all();

    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 86_400_000);

    const sourceRow = db.select({ value: sql<number>`count(*)` }).from(sources).get();
    const opportunityRow = db.select({ value: sql<number>`count(*)` }).from(opportunities).get();
    const openRow = db
      .select({ value: sql<number>`count(*)` })
      .from(opportunities)
      .where(
        and(
          eq(opportunities.status, "open"),
          isNotNull(opportunities.closesAt),
          gte(opportunities.closesAt, now),
        ),
      )
      .get();
    const weekRow = db
      .select({ value: sql<number>`count(*)` })
      .from(opportunities)
      .where(
        and(
          eq(opportunities.status, "open"),
          isNotNull(opportunities.closesAt),
          gte(opportunities.closesAt, now),
          sql`${opportunities.closesAt} <= ${weekAhead.getTime()}`,
        ),
      )
      .get();
    const unreadRow = db
      .select({ value: sql<number>`count(*)` })
      .from(notifications)
      .where(isNull(notifications.readAt))
      .get();

    return Response.json({
      healthy: true,
      version: "0.1.0",
      database: {
        path: dbPath(),
        sources: sourceRow?.value ?? 0,
        opportunities: opportunityRow?.value ?? 0,
      },
      deadlines: {
        open: openRow?.value ?? 0,
        thisWeek: weekRow?.value ?? 0,
      },
      notifications: {
        unread: unreadRow?.value ?? 0,
        desktop: getSetting("notifications.desktop", "false") === "true",
      },
      updates: {
        autoCheck: getSetting("updates.auto_check", "true") !== "false",
      },
      ai: {
        configured: hasSecret("opencode"),
        source: secretSource("opencode"),
      },
    });
  } catch (error) {
    return Response.json(
      {
        healthy: false,
        version: "0.1.0",
        error: error instanceof Error ? error.message : "unknown error",
      },
      { status: 500 },
    );
  }
}
