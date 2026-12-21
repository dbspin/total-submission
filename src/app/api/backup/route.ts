import { backupStatus } from "@/server/backup/full";

export const dynamic = "force-dynamic";

/** Progress of the running backup or restore, polled by Settings → Backup. */
export async function GET() {
  return Response.json(backupStatus());
}
