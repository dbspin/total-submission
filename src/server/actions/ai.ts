"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getSecret, clearSecretCache, deleteSecret, setSecret } from "../secrets";
import { activeProvider, aiReady, baseUrlOverride } from "../llm/client";
import { checkApplication, draftAnswer, type CheckResult, type DraftResult } from "../llm/drafting";
import { isProvider, type LlmProvider } from "../llm/providers";
import { getSetting, setSetting } from "../settings";
import { numberField } from "./form";

export async function setAiSettingsAction(formData: FormData): Promise<void> {
  setSetting("llm.enabled", formData.has("llm_enabled") ? "true" : "false");

  const changed = formData.getAll("_changed");
  const previous = activeProvider();
  const chosen = String(formData.get("provider") ?? "").trim().toLowerCase();
  const provider = isProvider(chosen) ? chosen : previous;
  if (provider !== previous) switchProvider(provider);

  const cap = numberField(formData, "cap");
  if (cap !== null && cap >= 0) {
    setSetting("llm.monthly_cap_usd", String(Math.round(cap * 100) / 100));
  }

  // Only a model id or address the person typed is stored, and only for the provider whose box it was.
  const owner = formData.get("model_for") === provider;
  const model = String(formData.get("model") ?? "").trim();
  if (model && owner && changed.includes("model")) {
    setSetting(`llm.model_${provider}`, model);
    setSetting("llm.model_extract", model);
  }
  if (owner && changed.includes("base_url") && provider !== "anthropic") {
    setSetting(`llm.base_url_${provider}`, String(formData.get("base_url") ?? "").trim());
  }

  revalidatePath("/", "layout");
}

/**
 * Each provider keeps its own model id and base URL: park the old one's, bring
 * back the new one's, so neither ever crosses from one provider to the other.
 */
function switchProvider(next: LlmProvider): void {
  const previous = activeProvider();
  if (!getSetting(`llm.model_${previous}`, "")) {
    setSetting(`llm.model_${previous}`, getSetting("llm.model_extract", ""));
  }
  setSetting(`llm.base_url_${previous}`, baseUrlOverride(previous));
  setSetting("llm.base_url", "");
  setSetting("llm.model_extract", getSetting(`llm.model_${next}`, ""));
  setSetting("llm.provider", next);
}

/**
 * Stores or clears a provider key.
 *
 * The key goes to the macOS Keychain — never to SQLite. The in-memory cache is
 * dropped so the next AI call picks the new value without a restart.
 */
export async function saveAiKeyAction(formData: FormData): Promise<void> {
  const provider = String(formData.get("key_provider") ?? "").trim().toLowerCase();
  if (!isProvider(provider)) return;

  const intent = String(formData.get("intent") ?? "save");
  let failure: string | null = null;

  try {
    if (intent === "clear") {
      deleteSecret(provider);
    } else {
      const key = String(formData.get("key") ?? "").trim();
      if (key.length >= 8) {
        setSecret(provider, key);
        clearSecretCache();
        // A first key is no use if another, keyless provider stays selected.
        if (!getSecret(activeProvider())) switchProvider(provider);
      } else {
        failure = "That key looks too short — nothing was saved.";
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }

  clearSecretCache();
  revalidatePath("/", "layout");

  if (failure) redirect(`/settings?ai_key_error=${encodeURIComponent(failure.slice(0, 240))}`);
  if (formData.get("return_to") === "welcome") redirect("/settings#ai");
}

/** The destination the person was shown must still be the one in force. */
const MOVED = "Your AI settings changed since this page opened. Reload it and check where the text will go.";

export async function draftAnswerAction(input: {
  destination: string;
  applicationId: string;
  requirementId: string;
  current: string;
  answerIds: string[];
  instructions: string;
}): Promise<DraftResult> {
  if (aiReady()?.id !== input.destination) return { ok: false, error: MOVED };
  return draftAnswer(input);
}

export async function checkApplicationAction(input: {
  destination: string;
  applicationId: string;
}): Promise<CheckResult> {
  if (aiReady()?.id !== input.destination) return { ok: false, error: MOVED };
  return checkApplication(input.applicationId);
}
