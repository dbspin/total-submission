import { execFileSync } from "node:child_process";

import type { LlmProvider } from "./llm/providers";

/**
 * Secret storage.
 *
 * In development a key may sit in `.env.local`. In the installed app there is no
 * env file at all — the key lives in the macOS Keychain, read once and cached
 * in memory. Nothing sensitive is ever written to SQLite or to config.json.
 */

export type SecretName = LlmProvider | "google_token_key";

const ENV_VARS: Record<SecretName, string> = {
  opencode: "OPENCODE_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  // Prefixed: a key exported for other tools must not switch AI on here.
  anthropic: "TOTAL_SUBMISSION_ANTHROPIC_API_KEY",
  custom: "TOTAL_SUBMISSION_CUSTOM_API_KEY",
  google_token_key: "TOTAL_SUBMISSION_TOKEN_KEY",
};

const SERVICE = "ie.totalsubmission";

const cache = new Map<SecretName, string | null>();

export function getSecret(name: SecretName): string | null {
  if (cache.has(name)) return cache.get(name) ?? null;

  const fromEnv = process.env[ENV_VARS[name]];
  if (fromEnv && fromEnv.trim().length > 0) {
    cache.set(name, fromEnv.trim());
    return fromEnv.trim();
  }

  if (process.platform === "darwin") {
    try {
      const value = execFileSync(
        "/usr/bin/security",
        ["find-generic-password", "-a", "totalsubmission", "-s", `${SERVICE}.${name}`, "-w"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ).trim();
      cache.set(name, value.length > 0 ? value : null);
      return value.length > 0 ? value : null;
    } catch {
      // No keychain entry — fall through.
    }
  }

  cache.set(name, null);
  return null;
}

export function hasSecret(name: SecretName): boolean {
  return getSecret(name) !== null;
}

/** Where the current key came from, for the settings screen. */
export function secretSource(name: SecretName): "env" | "keychain" | "missing" {
  const fromEnv = process.env[ENV_VARS[name]];
  if (fromEnv && fromEnv.trim().length > 0) return "env";
  return getSecret(name) ? "keychain" : "missing";
}

/** Masks a key so it can be shown in the UI as `sk-…4f2a`. */
export function maskSecret(name: SecretName): string | null {
  const value = getSecret(name);
  if (!value) return null;
  return value.length <= 8 ? "••••" : `${value.slice(0, 3)}…${value.slice(-4)}`;
}

/** Clears the in-memory cache — used after the key is changed in settings. */
export function clearSecretCache(): void {
  cache.clear();
}

const ACCOUNT = "totalsubmission";

/**
 * Stores a key in the macOS Keychain, replacing any existing entry.
 *
 * Deliberately loud on other platforms: pretending to save a key that the next
 * read cannot find would be a worse outcome than an error message.
 */
export function setSecret(name: SecretName, value: string): void {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error("The key is empty.");

  if (process.platform !== "darwin") {
    throw new Error(
      `Saving keys from the app needs the macOS Keychain. Set ${ENV_VARS[name]} in .env.local instead.`,
    );
  }

  execFileSync(
    "/usr/bin/security",
    ["add-generic-password", "-U", "-a", ACCOUNT, "-s", `${SERVICE}.${name}`, "-w", trimmed],
    { stdio: "ignore" },
  );

  cache.delete(name);
}

/** Removes the Keychain entry. Missing entries are not an error. */
export function deleteSecret(name: SecretName): void {
  if (process.platform === "darwin") {
    try {
      execFileSync(
        "/usr/bin/security",
        ["delete-generic-password", "-a", ACCOUNT, "-s", `${SERVICE}.${name}`],
        { stdio: "ignore" },
      );
    } catch {
      // Nothing stored — that is the desired end state anyway.
    }
  }

  cache.delete(name);
}

