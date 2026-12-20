/** The AI services the app can talk to. Plain data, safe to import anywhere. */

export const PROVIDER_IDS = ["opencode", "openrouter", "anthropic", "custom"] as const;
export type LlmProvider = (typeof PROVIDER_IDS)[number];

export const PROVIDERS: Record<
  LlmProvider,
  { label: string; keyHint: string; baseUrl: string; model: string; modelHint: string }
> = {
  opencode: {
    label: "opencode inference",
    keyHint: "Paste an opencode key (glm, deepseek, kimi…)",
    baseUrl: process.env.OPENCODE_BASE_URL ?? "https://opencode.ai/inference",
    model: "glm-5.3",
    modelHint: "e.g. glm-5.3",
  },
  openrouter: {
    label: "OpenRouter",
    keyHint: "sk-or-v1-…",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "",
    modelHint: "e.g. deepseek/deepseek-chat-v3.1",
  },
  anthropic: {
    label: "Anthropic",
    keyHint: "sk-ant-…",
    baseUrl: "https://api.anthropic.com",
    model: "claude-opus-5-5",
    modelHint: "e.g. claude-opus-5-5 or claude-sonnet-5-5",
  },
  custom: {
    label: "Custom (OpenAI-compatible)",
    keyHint: "API key for your service",
    baseUrl: "",
    model: "",
    modelHint: "the model id your service lists",
  },
};

export function isProvider(value: string): value is LlmProvider {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}
