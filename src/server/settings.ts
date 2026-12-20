import { eq } from "drizzle-orm";

import { getDb } from "./db";
import { settings } from "./db/schema";

export function getSettings(): Record<string, string> {
  const rows = getDb().select().from(settings).all();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export function getSetting(key: string, fallback: string): string {
  const row = getDb().select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? fallback;
}

/**
 * Writes only when the value changes: auto-save sends a whole card at once, and
 * a fresh timestamp on an untouched setting would beat another Mac's edit in sync.
 */
export function setSetting(key: string, value: string): void {
  if (getDb().select().from(settings).where(eq(settings.key, key)).get()?.value === value) return;
  getDb()
    .insert(settings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
    .run();
}

export function getNumberSetting(key: string, fallback: number): number {
  const parsed = Number(getSetting(key, String(fallback)));
  return Number.isFinite(parsed) ? parsed : fallback;
}
