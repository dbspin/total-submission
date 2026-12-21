import { eq } from "drizzle-orm";

import { getDb } from "../db";
import { events } from "../db/schema";

/**
 * "Not for me" / Restore. Stored in this computer's database only: scraped
 * events never sync, and listing runs leave the flag alone, so a dismissed
 * event stays gone when its listing is read again. Dismissing also takes the
 * star off.
 */
export function setEventDismissed(id: string, dismissed: boolean): void {
  getDb()
    .update(events)
    .set(dismissed ? { dismissed: true, starred: false, updatedAt: new Date() } : { dismissed: false, updatedAt: new Date() })
    .where(eq(events.id, id))
    .run();
}
