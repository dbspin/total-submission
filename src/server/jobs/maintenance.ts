import { and, desc, eq, gte, lt, or } from "drizzle-orm";

import { getDb } from "../db";
import { jobs } from "../db/schema";
import { notify } from "../notify";
import { getSetting, setSetting } from "../settings";

/**
 * Archives postings that have gone stale: unseen by any board for the retention
 * window, or expired more than a week ago. Starred roles are never touched, and
 * nothing is ever deleted — an archived advert is still there if you go looking.
 */
export function archiveStaleJobs(now = new Date()): number {
  const days = Number(getSetting("jobs.retention_days", "30")) || 30;
  const unseenCutoff = new Date(now.getTime() - days * 86_400_000);
  const expiryCutoff = new Date(now.getTime() - 7 * 86_400_000);

  const result = getDb()
    .update(jobs)
    .set({ archived: true, updatedAt: now })
    .where(
      and(
        eq(jobs.archived, false),
        eq(jobs.starred, false),
        or(lt(jobs.lastSeenAt, unseenCutoff), lt(jobs.expiresAt, expiryCutoff)),
      ),
    )
    .run();

  return result.changes;
}

/**
 * One notification a day at most, summarising new roles above the threshold.
 * Deliberately capped at three titles so the banner stays readable.
 */
export function sendJobDigest(now = new Date()): string {
  if (getSetting("jobs.digest", "daily") === "off") return "off";

  const lastSent = getSetting("jobs.last_digest_at", "");
  const lastAt = lastSent ? new Date(lastSent) : null;
  if (lastAt && now.getTime() - lastAt.getTime() < 20 * 3_600_000) return "already sent today";

  const minScore = Number(getSetting("jobs.min_score", "40")) || 40;
  const since = lastAt ?? new Date(now.getTime() - 24 * 3_600_000);

  const fresh = getDb()
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.archived, false),
        gte(jobs.matchScore, minScore),
        gte(jobs.firstSeenAt, since),
      ),
    )
    .orderBy(desc(jobs.matchScore))
    .all();

  setSetting("jobs.last_digest_at", now.toISOString());
  if (fresh.length === 0) return "nothing new";

  notify({
    kind: "new_job",
    title:
      fresh.length === 1 ? "1 new job match" : `${fresh.length} new job matches`,
    body: fresh
      .slice(0, 3)
      .map((job) => `${job.title}${job.employer ? ` — ${job.employer}` : ""}`)
      .join(" · "),
    url: `/jobs/${fresh[0].id}`,
    entityType: "job",
    entityId: fresh[0].id,
  });

  return `${fresh.length} jobs`;
}
