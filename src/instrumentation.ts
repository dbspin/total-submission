/**
 * Starts the background scheduler once per server process.
 *
 * Next runs this on boot for both `next dev` and `next start` (including the
 * standalone build), which is what makes the installed app self-sufficient —
 * no separate worker, no cron entry.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { ensureDocumentsDir } = await import("./server/db/paths");
  ensureDocumentsDir();

  const { startScheduler } = await import("./server/jobs/scheduler");
  startScheduler();
}
