"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { spawn } from "node:child_process";

import { FORMAT_KEYS } from "../format";
import { THEME_KEY, normalizeTheme } from "@/lib/theme";
import { CELEBRATION_KEY, SOUND_KEY } from "@/lib/celebrate";
import { CURRENCY_CHOICES } from "@/lib/locale";
import { runSyncInBackground, syncFolder } from "../sync/engine";
import { probeSyncFolder } from "../sync/folder-access";
import { DISCLAIMER_SETTING } from "@/lib/disclaimer";
import { getSetting, setSetting } from "../settings";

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
  let help = "";
  if (!folder.startsWith("/") && !folder.startsWith("~")) {
    failure = "Give the full path of a folder, starting with / or ~.";
  } else {
    const before = getSetting("sync.folder", "");
    setSetting("sync.folder", folder);
    const problem = probeSyncFolder(syncFolder()!);
    if (problem) {
      // Don't leave sync switched on at a folder the app can't use.
      setSetting("sync.folder", before);
      failure = problem.message;
      if (problem.permission) help = "permission";
    } else {
      // Saved; the first sync (it may copy many files) carries on behind the page.
      // A failure there shows under "Last sync" with the same help.
      void runSyncInBackground().catch(() => undefined);
    }
  }

  revalidatePath("/settings");
  revalidatePath("/projects");
  revalidatePath("/apply");
  if (failure) {
    const tail = help ? `&sync_help=${help}` : "";
    redirect(`/settings?sync_error=${encodeURIComponent(failure.slice(0, 300))}${tail}`);
  }
}

export async function syncNowAction(): Promise<void> {
  void runSyncInBackground().catch(() => undefined);
  revalidatePath("/settings");
}

/** Opens System Settings → Privacy & Security at the pane where the app can be allowed into folders. */
export async function openPrivacySettingsAction(formData: FormData): Promise<void> {
  if (process.platform !== "darwin") return;
  const pane = formData.get("pane") === "disk" ? "Privacy_AllFiles" : "Privacy_FilesAndFolders";
  const child = spawn("open", [`x-apple.systempreferences:com.apple.preference.security?${pane}`], {
    stdio: "ignore",
    detached: true,
  });
  child.on("error", () => {});
  child.unref();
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
