"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { clearActivity, markActivitySeen, removeActivityEntry, restoreChange } from "../shared/activity";
import { syncAllSpaces } from "../shared/space";
import { setSetting } from "../settings";

export async function markActivitySeenAction(): Promise<void> {
  markActivitySeen();
  revalidatePath("/activity");
}

export async function restoreChangeAction(formData: FormData): Promise<void> {
  const result = restoreChange(String(formData.get("entry_id") ?? ""));
  revalidatePath("/activity");
  redirect(`/activity?note=${encodeURIComponent(result.message.slice(0, 240))}`);
}

export async function syncSharedAllAction(): Promise<void> {
  const result = syncAllSpaces();
  revalidatePath("/activity");
  redirect(`/activity?note=${encodeURIComponent(result.message.slice(0, 240))}`);
}

/** The name other people see beside your changes (the same name Sync shows for this Mac). */
export async function saveActivityNameAction(formData: FormData): Promise<void> {
  setSetting("sync.device_name", String(formData.get("device_name") ?? "").trim().slice(0, 60));
  revalidatePath("/activity");
  revalidatePath("/settings");
}

export async function removeActivityEntryAction(formData: FormData): Promise<void> {
  removeActivityEntry(String(formData.get("entry_id") ?? ""));
  revalidatePath("/activity");
}

export async function clearActivityAction(): Promise<void> {
  clearActivity();
  revalidatePath("/activity");
}
