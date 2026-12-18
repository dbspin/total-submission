import { and, gte, sql } from "drizzle-orm";

import { getDb } from "../db";
import { llmRuns } from "../db/schema";
import { getSecret, maskSecret, secretSource } from "../secrets";
import { getSetting } from "../settings";

/**
 * The single place an AI call happens.
 *
 * Everything is user-triggered, every call is recorded with its real cost, and a
 * monthly cap stops spending before it becomes a surprise. With no key
 * configured the app keeps working — features degrade to manual entry.
 */

const BASE_URL = process.env.OPENCODE_BASE_URL ?? "https://opencode.ai/inference";
const OPENROUTER_BASE = "https://openrouter.ai/api/v1";

export type LlmProvider = "opencode" | "openrouter";

export type ProviderConfig = {
  provider: LlmProvider;
  key: string | null;
  baseUrl: string;
  secretName: "opencode" | "openrouter";
};

/** Which provider, key and base URL to use — all editable in Settings. */
export function resolveProvider(): ProviderConfig {
  const provider = (getSetting("llm.provider", "opencode") || "opencode").toLowerCase();
  const chosen: LlmProvider = provider === "openrouter" ? "openrouter" : "opencode";
  const secretName: "opencode" | "openrouter" = chosen === "openrouter" ? "openrouter" : "opencode";
  const override = getSetting("llm.base_url", "").trim();

  return {
    provider: chosen,
    secretName,
    key: getSecret(secretName),
    baseUrl: override || (chosen === "openrouter" ? OPENROUTER_BASE : BASE_URL),
  };
}

/**
 * Each provider remembers its own model id.
 *
 * One shared id meant switching to OpenRouter silently carried `glm-5.3`, which
 * OpenRouter would reject. Reading falls back to the previously saved single id
 * only for the provider that was active, so an existing install keeps working.
 */
export function modelFor(provider: LlmProvider): string {
  const own = getSetting(`llm.model_${provider}`, "").trim();
  if (own) return own;

  const active = (getSetting("llm.provider", "opencode") || "opencode").toLowerCase();
  if (active === provider) {
    const shared = getSetting("llm.model_extract", "").trim();
    if (shared) return shared;
  }

  return provider === "opencode" ? "glm-5.3" : "";
}

export type LlmFailure = "no_key" | "disabled" | "cap_reached" | "failed";

export type LlmResult<T> =
  | { ok: true; data: T; costUsd: number; model: string }
  | { ok: false; error: string; code: LlmFailure };

export type JsonCall = {
  /** Shown in the spend dashboard, e.g. "url_capture". */
  feature: string;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  schemaName?: string;
  maxOutputTokens?: number;
};

function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export function monthlySpend(): number {
  const row = getDb()
    .select({ total: sql<number>`coalesce(sum(${llmRuns.costUsd}), 0)` })
    .from(llmRuns)
    .where(gte(llmRuns.createdAt, monthStart()))
    .get();
  return row?.total ?? 0;
}

export function recordRun(input: {
  feature: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  costUsd?: number;
  error?: string | null;
}): void {
  getDb()
    .insert(llmRuns)
    .values({
      id: crypto.randomUUID(),
      feature: input.feature,
      model: input.model,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
      costUsd: input.costUsd ?? 0,
      error: input.error ?? null,
    })
    .run();
}

/** Pulls the text out of either API family's response shape. */
function extractContent(payload: Record<string, unknown>): string {
  const choices = payload.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices?.[0]?.message?.content) return choices[0].message.content;

  if (typeof payload.output_text === "string") return payload.output_text;

  const output = payload.output as Array<{ content?: Array<{ text?: string }> }> | undefined;
  if (output) {
    for (const item of output) {
      for (const part of item.content ?? []) {
        if (typeof part.text === "string") return part.text;
      }
    }
  }
  return "";
}

function readUsage(payload: Record<string, unknown>): {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
} {
  const usage = (payload.usage ?? {}) as Record<string, unknown>;
  const inputTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0) || 0;
  const outputTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0) || 0;
  const cost = Number(usage.cost ?? 0);
  return { inputTokens, outputTokens, costUsd: Number.isFinite(cost) ? cost : 0 };
}

/**
 * Calls the model and returns validated JSON.
 *
 * GPT-family models are served by `/responses`, open models by
 * `/chat/completions` — the model name decides which, so changing the model in
 * settings doesn't need a code change.
 */
export async function callJson<T>(call: JsonCall): Promise<LlmResult<T>> {
  if (getSetting("llm.enabled", "true") === "false") {
    return { ok: false, code: "disabled", error: "AI features are switched off in Settings." };
  }

  const { provider, key, baseUrl } = resolveProvider();
  if (!key) {
    return {
      ok: false,
      code: "no_key",
      error:
        provider === "openrouter"
          ? "No OpenRouter key configured. Add one with: security add-generic-password -a totalsubmission -s ie.totalsubmission.openrouter -w <key>"
          : "No opencode key configured. Add one with: security add-generic-password -a totalsubmission -s ie.totalsubmission.opencode -w <key>",
    };
  }

  const model = modelFor(provider);
  if (!model) {
    return {
      ok: false,
      code: "failed",
      error: "No model id set. Add one in Settings → AI spend this month.",
    };
  }

  const cap = Number(getSetting("llm.monthly_cap_usd", "2")) || 0;
  const spent = monthlySpend();

  if (cap > 0 && spent >= cap) {
    return {
      ok: false,
      code: "cap_reached",
      error: `Monthly AI cap reached ($${spent.toFixed(2)} of $${cap.toFixed(2)}). Raise it in Settings to continue.`,
    };
  }

  const schemaName = call.schemaName ?? "result";
  const isGpt = /^gpt|^o\d/i.test(model);
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const url =
    provider === "openrouter"
      ? `${cleanBase}/chat/completions`
      : isGpt
        ? `${cleanBase}/openai/v1/responses`
        : `${cleanBase}/openai/v1/chat/completions`;

  const body = isGpt
    ? {
        model,
        input: [
          { role: "system", content: [{ type: "input_text", text: call.system }] },
          { role: "user", content: [{ type: "input_text", text: call.user }] },
        ],
        max_output_tokens: call.maxOutputTokens ?? 900,
        text: {
          format: { type: "json_schema", name: call.schemaName ?? "result", schema: call.schema, strict: true },
        },
      }
    : {
        model,
        messages: [
          { role: "system", content: call.system },
          { role: "user", content: call.user },
        ],
        max_tokens: call.maxOutputTokens ?? 900,
        temperature: 0,
        response_format: {
          type: "json_schema",
          json_schema: { name: schemaName, schema: call.schema, strict: true },
        },
      };

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        // OpenRouter uses these for attribution; harmless elsewhere.
        "x-title": "Total Submission",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });

    const raw = await response.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Leave it empty; the snippet below explains what came back.
    }

    if (!response.ok) {
      const snippet = raw.slice(0, 300);
      recordRun({ feature: call.feature, model, error: `HTTP ${response.status}: ${snippet}` });
      return {
        ok: false,
        code: "failed",
        error: `The model call failed (HTTP ${response.status}). ${snippet}`,
      };
    }

    const usage = readUsage(payload);
    recordRun({
      feature: call.feature,
      model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costUsd: usage.costUsd,
    });

    const content = extractContent(payload);
    if (!content) return { ok: false, code: "failed", error: "The model returned no text." };

    try {
      return { ok: true, data: JSON.parse(content) as T, costUsd: usage.costUsd, model };
    } catch {
      return {
        ok: false,
        code: "failed",
        error: `The model returned text that is not JSON: ${content.slice(0, 200)}`,
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    recordRun({ feature: call.feature, model, error: message });
    return { ok: false, code: "failed", error: message };
  }
}

export type SpendSummary = {
  monthSpend: number;
  monthCalls: number;
  cap: number;
  byFeature: Array<{ feature: string; calls: number; cost: number }>;
  lastError: string | null;
  enabled: boolean;
  hasKey: boolean;
  model: string;
  /** Each provider's remembered model id. */
  models: Record<LlmProvider, string>;
  keys: Record<LlmProvider, { source: "env" | "keychain" | "missing"; masked: string | null }>;
  provider: LlmProvider;
  baseUrl: string;
};

export function spendSummary(): SpendSummary {
  const db = getDb();
  const since = monthStart();
  const provider = resolveProvider();

  const totals = db
    .select({
      cost: sql<number>`coalesce(sum(${llmRuns.costUsd}), 0)`,
      calls: sql<number>`count(*)`,
    })
    .from(llmRuns)
    .where(gte(llmRuns.createdAt, since))
    .get();

  const byFeature = db
    .select({
      feature: llmRuns.feature,
      calls: sql<number>`count(*)`,
      cost: sql<number>`coalesce(sum(${llmRuns.costUsd}), 0)`,
    })
    .from(llmRuns)
    .where(gte(llmRuns.createdAt, since))
    .groupBy(llmRuns.feature)
    .all();

  const lastErrorRow = db
    .select({ error: llmRuns.error })
    .from(llmRuns)
    .where(and(gte(llmRuns.createdAt, since), sql`${llmRuns.error} is not null`))
    .orderBy(sql`${llmRuns.createdAt} desc`)
    .get();

  return {
    monthSpend: totals?.cost ?? 0,
    monthCalls: totals?.calls ?? 0,
    cap: Number(getSetting("llm.monthly_cap_usd", "2")) || 0,
    byFeature,
    lastError: lastErrorRow?.error ?? null,
    enabled: getSetting("llm.enabled", "true") !== "false",
    hasKey: Boolean(provider.key),
    model: modelFor(provider.provider),
    models: {
      opencode: modelFor("opencode"),
      openrouter: modelFor("openrouter"),
    },
    keys: {
      opencode: { source: secretSource("opencode"), masked: maskSecret("opencode") },
      openrouter: { source: secretSource("openrouter"), masked: maskSecret("openrouter") },
    },
    provider: provider.provider,
    baseUrl: getSetting("llm.base_url", "").trim(),
  };
}
