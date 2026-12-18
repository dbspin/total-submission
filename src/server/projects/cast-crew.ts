import { getDb } from "../db";
import { projects } from "../db/schema";
import { eq } from "drizzle-orm";
import { updateProject } from "./service";

/**
 * Cast and crew of a film: a role and a name per entry.
 *
 * Imports (FilmFreeway page, IMDb page) only ever add credits that are missing:
 * what the person typed is never changed, reordered or removed.
 */
export type Credit = { role: string; name: string };

const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const key = (value: string) => clean(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Drops empty rows and trims; keeps order. A row with a name but no role is kept. */
export function normalizeCredits(list: Credit[]): Credit[] {
  return list.map((c) => ({ role: clean(c.role), name: clean(c.name) })).filter((c) => c.name !== "");
}

/** `existing` untouched, then any `incoming` credit whose role+name isn't there yet. */
export function mergeCredits(existing: Credit[], incoming: Credit[]): { merged: Credit[]; added: Credit[] } {
  const have = new Set(existing.map((c) => `${key(c.role)}|${key(c.name)}`));
  const added: Credit[] = [];
  for (const raw of normalizeCredits(incoming)) {
    const k = `${key(raw.role)}|${key(raw.name)}`;
    if (have.has(k)) continue;
    have.add(k);
    added.push(raw);
  }
  return { merged: [...existing, ...added], added };
}

export function getCredits(projectId: string): Credit[] {
  return getDb().select({ c: projects.castCrew }).from(projects).where(eq(projects.id, projectId)).get()?.c ?? [];
}

/** Adds the missing credits to a project; returns the ones added. */
export function addCredits(projectId: string, incoming: Credit[], options: { dry?: boolean } = {}): Credit[] {
  const { merged, added } = mergeCredits(getCredits(projectId), incoming);
  if (added.length > 0 && !options.dry) updateProject(projectId, { castCrew: merged });
  return added;
}

export function setCredits(projectId: string, list: Credit[]): void {
  updateProject(projectId, { castCrew: normalizeCredits(list) });
}
