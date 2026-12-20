"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { getDb } from "../db";
import { events } from "../db/schema";
import { setEventDismissed } from "../events/dismiss";
import { archivePastEvents, refreshAllEventSources, rescoreAllEvents } from "../events/run";
import { EVENT_KINDS as ALL_EVENT_KINDS } from "../db/schema";
import { setSetting } from "../settings";
import { numberField } from "./form";

/** Manual "check listings" on the Events tab. */
export async function refreshEventsAction(): Promise<void> {
  await refreshAllEventSources();
  archivePastEvents();
  revalidatePath("/events");
  revalidatePath("/settings");
}

/** Settings → Events. Re-scores every stored event so the change shows at once. */
export async function saveEventSettingsAction(formData: FormData): Promise<void> {
  setSetting("events.enabled", formData.has("events_enabled") ? "true" : "false");
  setSetting("events.hidden_kinds", ALL_EVENT_KINDS.filter((kind) => formData.has(`hide_${kind}`)).join(","));

  const minScore = numberField(formData, "min_score");
  if (minScore !== null) {
    setSetting("events.min_score", String(Math.max(0, Math.min(100, Math.round(minScore)))));
  }
  const maxPrice = numberField(formData, "max_price");
  if (maxPrice !== null) {
    setSetting("events.max_price", String(Math.max(0, Math.min(200, Math.round(maxPrice)))));
  }
  const terms = (name: string) =>
    String(formData.get(name) ?? "")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean)
      .join(", ");
  setSetting("events.extra_terms", terms("extra_terms"));
  setSetting("events.mute_terms", terms("mute_terms"));

  rescoreAllEvents();
  revalidatePath("/settings");
  revalidatePath("/events");
}

export async function toggleEventStarAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const db = getDb();
  const row = db.select({ starred: events.starred }).from(events).where(eq(events.id, id)).get();
  if (!row) return;

  db.update(events)
    .set({ starred: !row.starred, updatedAt: new Date() })
    .where(eq(events.id, id))
    .run();

  revalidatePath("/focus");
  revalidatePath("/events");
  revalidatePath(`/events/${id}`);
}

/** "Not for me" on an event row, or Restore from the Dismissed view. See events/dismiss.ts. */
export async function setEventDismissedAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  setEventDismissed(id, String(formData.get("dismissed") ?? "") === "1");

  revalidatePath("/focus");
  revalidatePath("/events");
  revalidatePath(`/events/${id}`);
}
