import Anthropic from "@anthropic-ai/sdk";
import { and, gte, sql } from "drizzle-orm";

import { getDb } from "../db";
import { llmRuns } from "../db/schema";
import { getSecret, maskSecret, secretSource } from "../secrets";
import { getSetting, getSettings } from "../settings";
import { PROVIDERS, PROVIDER_IDS, isProvider, type LlmProvider } from "./providers";

/**
 * The single place an AI call happens.
 *
 * Everything is user-triggered, every call is recorded with its cost, and a
 * monthly cap stops spending before it becomes a surprise. Until a key has been
 * added, the app shows no AI controls at all (see aiReady).
 */

export type { LlmProvider };

export function activeProvider(): LlmProvider {
  const stored = getSetting("llm.provider", "opencode").toLowerCase();
  return isProvider(stored) ? stored : "opencode";
}

/**
 * Each provider keeps its own base URL, so switching never sends one service's
 * key to another's address. Anthropic's is fixed. The single `llm.base_url` of
 * earlier builds belongs to whichever provider was selected.
 */
export function baseUrlOverride(provider: LlmProvider): string {
  if (provider === "anthropic") return "";
  const all = getSettings();
  const own = all[`llm.base_url_${provider}`];
  if (own !== undefined) return own.trim();
  const legacyOwner = provider === "opencode" || provider === "openrouter";
  return legacyOwner && activeProvider() === provider ? (all["llm.base_url"] ?? "").trim() : "";
}

export function baseUrlFor(provider: LlmProvider): string {
  return (baseUrlOverride(provider) || PROVIDERS[provider].baseUrl).replace(/\/+$/, "");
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

  if (activeProvider() === provider) {
    const shared = getSetting("llm.model_extract", "").trim();
    if (shared) return shared;
  }

  return PROVIDERS[provider].model;
}

/** True once a key has been added for any provider. */
export function aiKeyAdded(): boolean {
  return PROVIDER_IDS.some((id) => getSecret(id) !== null);
}

export type AiDestination = { id: string; label: string; host: string; model: string };

/**
 * Where an AI request would go right now, or null when AI features must stay
 * hidden: switched off, no key for the chosen provider, or not fully set up.
 */
export function aiReady(): AiDestination | null {
  if (getSetting("llm.enabled", "true") === "false") return null;
  const provider = activeProvider();
  const model = modelFor(provider);
  if (!getSecret(provider) || !model) return null;
  const url = parseEndpoint(baseUrlFor(provider));
  if (!url) return null;
  const label = provider === "custom" ? "your custom AI service" : PROVIDERS[provider].label;
  return { id: `${provider}|${url.host}`, label, host: url.host, model };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A key and personal text only travel over https, except to this computer. */
export function parseEndpoint(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url;
    return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname) ? url : null;
  } catch {
    return null;
  }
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

/**
 * Services that report no price are estimated, so the monthly cap still works.
 * USD per million tokens, input then output; unknown models are priced high.
 */
const CLAUDE_PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.5, 2.5],
  "claude-fable-5-2": [8, 40],
};

function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const [input, output] = CLAUDE_PRICES[model] ?? [10, 50];
  return (inputTokens * input + outputTokens * output) / 1_000_000;
}

type Usage = { inputTokens: number; outputTokens: number; costUsd: number };

function readUsage(payload: Record<string, unknown>, model: string, local: boolean): Usage {
  const usage = (payload.usage ?? {}) as Record<string, unknown>;
  const inputTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0) || 0;
  const outputTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0) || 0;
  const reported = Number(usage.cost);
  const costUsd =
    usage.cost !== undefined && Number.isFinite(reported)
      ? reported
      : local
        ? 0
        : estimateCost(model, inputTokens, outputTokens);
  return { inputTokens, outputTokens, costUsd };
}

type Reply = { ok: true; content: string; usage: Usage } | { ok: false; error: string; usage?: Usage };

/** Anthropic's own API, through the official SDK. */
async function askAnthropic(call: JsonCall, model: string, key: string): Promise<Reply> {
  const client = new Anthropic({
    apiKey: key,
    authToken: null,
    baseURL: PROVIDERS.anthropic.baseUrl,
    timeout: 180_000,
  });
  // Haiku 4.5 and older reject `effort`; newer models that refuse can fall back.
  const current = /^claude-(opus|sonnet|fable)-5/.test(model);
  const fallback = /^claude-(opus-5|sonnet-5-5|fable-5)/.test(model);
  const response = await client.beta.messages.create({
    model,
    max_tokens: 16000,
    system: call.system,
    messages: [{ role: "user", content: call.user }],
    output_config: {
      format: { type: "json_schema", schema: call.schema },
      ...(current ? { effort: "low" as const } : {}),
    },
    ...(fallback
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
      : {}),
  });

  const usage = readUsage({ usage: response.usage }, model, false);
  if (response.stop_reason === "refusal") {
    return { ok: false, usage, error: "The model declined to answer this request." };
  }
  if (response.stop_reason === "max_tokens") {
    return { ok: false, usage, error: "The answer was cut off before it finished. Try less text." };
  }
  const content = response.content.map((block) => (block.type === "text" ? block.text : "")).join("");
  return { ok: true, content, usage };
}

/** opencode, OpenRouter and any other OpenAI-compatible service. */
async function askOpenAiStyle(
  call: JsonCall,
  provider: LlmProvider,
  model: string,
  key: string,
): Promise<Reply> {
  const base = parseEndpoint(baseUrlFor(provider));
  if (!base) return { ok: false, error: "The base URL must start with https:// (http only for this computer)." };

  const cleanBase = baseUrlFor(provider);
  // On opencode, GPT-family models are served by `/responses`, open models by `/chat/completions`.
  const responses = provider === "opencode" && /^gpt|^o\d/i.test(model);
  const url =
    provider === "opencode"
      ? `${cleanBase}/openai/v1/${responses ? "responses" : "chat/completions"}`
      : `${cleanBase}/chat/completions`;
  const maxTokens = call.maxOutputTokens ?? 900;
  const schemaName = call.schemaName ?? "result";

  const strict: Record<string, unknown> = responses
    ? {
        model,
        input: [
          { role: "system", content: [{ type: "input_text", text: call.system }] },
          { role: "user", content: [{ type: "input_text", text: call.user }] },
        ],
        max_output_tokens: maxTokens,
        text: { format: { type: "json_schema", name: schemaName, schema: call.schema, strict: true } },
      }
    : {
        model,
        messages: [
          { role: "system", content: call.system },
          { role: "user", content: call.user },
        ],
        max_tokens: maxTokens,
        temperature: 0,
        response_format: {
          type: "json_schema",
          json_schema: { name: schemaName, schema: call.schema, strict: true },
        },
      };

  const send = async (body: Record<string, unknown>) => {
    const response = await fetch(url, {
      method: "POST",
      // A redirect would carry the text somewhere the person was not told about.
      redirect: "error",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        // OpenRouter uses these for attribution; harmless elsewhere.
        "x-title": "Total Submission",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
    return { response, raw: await response.text() };
  };

  let { response, raw } = await send(strict);

  // Many compatible services accept less than OpenAI does: try once more, plainly.
  if (response.status === 400 && !responses) {
    const tokens = raw.includes("max_completion_tokens") ? "max_completion_tokens" : "max_tokens";
    ({ response, raw } = await send({
      model,
      messages: [
        {
          role: "system",
          content: `${call.system}\n\nReply with JSON only, matching this schema:\n${JSON.stringify(call.schema)}`,
        },
        { role: "user", content: call.user },
      ],
      [tokens]: maxTokens,
    }));
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // Leave it empty; the snippet below explains what came back.
  }

  if (!response.ok) {
    const snippet = raw.replaceAll(key, "•••").slice(0, 300);
    return { ok: false, error: `The model call failed (HTTP ${response.status}). ${snippet}` };
  }

  return {
    ok: true,
    content: extractContent(payload),
    usage: readUsage(payload, model, LOCAL_HOSTS.has(base.hostname)),
  };
}

/** Models that were not held to a schema sometimes wrap their JSON in prose or fences. */
function parseJson(content: string): unknown {
  try {
    return JSON.parse(content);
  } catch {
    return JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1));
  }
}

/** Calls the chosen service and returns JSON shaped by `call.schema`. */
export async function callJson<T>(call: JsonCall): Promise<LlmResult<T>> {
  if (getSetting("llm.enabled", "true") === "false") {
    return { ok: false, code: "disabled", error: "AI features are switched off in Settings." };
  }

  const provider = activeProvider();
  const key = getSecret(provider);
  if (!key) {
    return {
      ok: false,
      code: "no_key",
      error: `No ${PROVIDERS[provider].label} key configured. Add one in Settings.`,
    };
  }

  const model = modelFor(provider);
  if (!model) {
    return { ok: false, code: "failed", error: "No model id set. Add one in Settings → AI." };
  }

  const cap = Number(getSetting("llm.monthly_cap_usd", "2")) || 0;
  const spent = monthlySpend();

  if (spent >= cap) {
    return {
      ok: false,
      code: "cap_reached",
      error: `Monthly AI cap reached ($${spent.toFixed(2)} of $${cap.toFixed(2)}). Raise it in Settings to continue.`,
    };
  }

  try {
    const reply =
      provider === "anthropic"
        ? await askAnthropic(call, model, key)
        : await askOpenAiStyle(call, provider, model, key);

    recordRun({ feature: call.feature, model, ...reply.usage, error: reply.ok ? null : reply.error });
    if (!reply.ok) return { ok: false, code: "failed", error: reply.error };
    if (!reply.content) return { ok: false, code: "failed", error: "The model returned no text." };

    try {
      return { ok: true, data: parseJson(reply.content) as T, costUsd: reply.usage.costUsd, model };
    } catch {
      return {
        ok: false,
        code: "failed",
        error: `The model returned text that is not JSON: ${reply.content.slice(0, 200)}`,
      };
    }
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replaceAll(key, "•••");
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
  anyKey: boolean;
  model: string;
  keys: Record<LlmProvider, { source: "env" | "keychain" | "missing"; masked: string | null }>;
  provider: LlmProvider;
  baseUrl: string;
};

export function spendSummary(): SpendSummary {
  const db = getDb();
  const since = monthStart();
  const provider = activeProvider();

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
    hasKey: Boolean(getSecret(provider)),
    anyKey: aiKeyAdded(),
    model: modelFor(provider),
    keys: Object.fromEntries(
      PROVIDER_IDS.map((id) => [id, { source: secretSource(id), masked: maskSecret(id) }]),
    ) as SpendSummary["keys"],
    provider,
    baseUrl: baseUrlOverride(provider),
  };
}
