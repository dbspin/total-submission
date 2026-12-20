"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { mkdirSync } from "node:fs";

import { FORMAT_KEYS } from "../format";
import { THEME_KEY, normalizeTheme } from "@/lib/theme";
import { CELEBRATION_KEY, SOUND_KEY } from "@/lib/celebrate";
import { CURRENCY_CHOICES } from "@/lib/locale";
import { backupDatabase } from "../jobs/backup";
import { runSync, syncFolder } from "../sync/engine";
import { DISCLAIMER_SETTING } from "@/lib/disclaimer";
import { setSetting } from "../settings";

/** Flips the app between its two looks: "field" (calm hardware) and "loud" (graphic poster). */
export async function setLookAction(formData: FormData): Promise<void> {
  const look = formData.get("look") === "loud" ? "loud" : "field";
  setSetting("ui.look", look);
  revalidatePath("/", "layout");
}

/** Settings → Appearance: follow the computer's light/dark setting, or force one. */
export async function setThemeAction(formData: FormData): Promise<void> {
  setSetting(THEME_KEY, normalizeTheme(String(formData.get("theme") ?? "")));
  revalidatePath("/", "layout");
}

/** Settings → Celebration: switch the submitted tick and its bell on or off. */
export async function saveCelebrationAction(formData: FormData): Promise<void> {
  setSetting(SOUND_KEY, formData.has("sound") ? "true" : "false");
  setSetting(CELEBRATION_KEY, formData.has("celebration") ? "true" : "false");
  revalidatePath("/", "layout");
}

/** Settings → Money and dates. Only changes how things are shown; stored values stay as they are. */
export async function saveFormatSettingsAction(formData: FormData): Promise<void> {
  const currency = String(formData.get("currency") ?? "auto");
  const allowed: string[] = ["auto", "custom", ...CURRENCY_CHOICES];
  setSetting(FORMAT_KEYS.currency, allowed.includes(currency) ? currency : "auto");
  setSetting(FORMAT_KEYS.symbol, String(formData.get("currency_symbol") ?? "").trim().slice(0, 4));
  const dates = String(formData.get("dates") ?? "auto");
  setSetting(FORMAT_KEYS.dates, ["auto", "dmy", "mdy"].includes(dates) ? dates : "auto");
  revalidatePath("/", "layout");
}

/** Remembers that the first-run disclaimer was accepted on this Mac. */
export async function acknowledgeDisclaimerAction(): Promise<void> {
  setSetting(DISCLAIMER_SETTING, new Date().toISOString());
  revalidatePath("/", "layout");
}

export async function backupNowAction(): Promise<void> {
  backupDatabase();
  revalidatePath("/settings");
}

/**
 * Saves the sync folder and this computer's name, then syncs straight away so
 * the person sees whether the folder works. `intent=stop` turns sync off.
 */
export async function saveDeviceNameAction(formData: FormData): Promise<void> {
  setSetting("sync.device_name", String(formData.get("device_name") ?? "").trim().slice(0, 60));
  revalidatePath("/settings");
}

export async function saveSyncSettingsAction(formData: FormData): Promise<void> {
  const intent = String(formData.get("intent") ?? "save");
  if (intent === "stop") {
    setSetting("sync.folder", "");
    revalidatePath("/settings");
    return;
  }

  const folder = String(formData.get("folder") ?? "").trim();
  if (formData.has("device_name")) await saveDeviceNameAction(formData);

  let failure: string | null = null;
  if (!folder.startsWith("/") && !folder.startsWith("~")) {
    failure = "Give the full path of a folder, starting with / or ~.";
  } else {
    setSetting("sync.folder", folder);
    try {
      mkdirSync(syncFolder()!, { recursive: true });
      const result = runSync();
      if (!result.ok) failure = result.message;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }

  revalidatePath("/settings");
  revalidatePath("/projects");
  revalidatePath("/apply");
  if (failure) redirect(`/settings?sync_error=${encodeURIComponent(failure.slice(0, 240))}`);
}

export async function syncNowAction(): Promise<void> {
  const result = runSync();
  revalidatePath("/settings");
  revalidatePath("/projects");
  revalidatePath("/apply");
  if (!result.ok) redirect(`/settings?sync_error=${encodeURIComponent(result.message.slice(0, 240))}`);
}

/** Settings → Updates. The Mac app reads this from /api/health and never installs on its own. */
export async function saveNotificationSettingsAction(formData: FormData): Promise<void> {
  setSetting("notifications.desktop", formData.has("desktop") ? "true" : "false");
  setSetting("notifications.frequency", formData.get("frequency") === "daily" ? "daily" : "hourly");
  revalidatePath("/settings");
}

export async function saveUpdateSettingsAction(formData: FormData): Promise<void> {
  setSetting("updates.auto_check", formData.has("auto_check") ? "true" : "false");
  revalidatePath("/settings");
}
