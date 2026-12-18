import { cn } from "@/lib/utils";
import { saveAiKeyAction, setAiSettingsAction } from "@/server/actions";
import { spendSummary } from "@/server/llm/client";

const fieldClass =
  "w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[12.5px] text-ink focus:border-line-strong focus:outline-none";

/** The providers the app can talk to; each holds its own key and model id. */
const KEY_PROVIDERS: Array<{
  id: "opencode" | "openrouter";
  label: string;
  placeholder: string;
}> = [
  {
    id: "opencode",
    label: "opencode inference",
    placeholder: "Paste an opencode key (glm, deepseek, kimi…)",
  },
  { id: "openrouter", label: "OpenRouter", placeholder: "sk-or-v1-…" },
];

/** AI spend, cap and model — with the numbers coming from the call ledger. */
export function AiSpendSection() {
  const spend = spendSummary();
  const pct = spend.cap > 0 ? Math.min(100, (spend.monthSpend / spend.cap) * 100) : 0;

  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">AI spend this month</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            {spend.hasKey
              ? `Using ${spend.provider}.`
              : `No key for ${spend.provider} yet — AI features stay off.`}{" "}
            Calls happen only when you ask for them.
          </p>
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide",
            spend.enabled
              ? "border-accent/30 bg-accent-soft text-accent-strong"
              : "border-line bg-surface-muted text-ink-faint",
          )}
        >
          {spend.enabled ? "On" : "Off"}
        </span>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="readout text-3xl leading-none text-ink">
          ${spend.monthSpend.toFixed(2)}
        </span>
        <span className="text-[12px] text-ink-faint">
          of ${spend.cap.toFixed(2)} · {spend.monthCalls} call{spend.monthCalls === 1 ? "" : "s"}
        </span>
      </div>

      <div className="meter mt-2">
        <div
          className={cn("meter-fill", pct >= 90 ? "bg-danger" : "bg-accent")}
          style={{ width: `${pct}%` }}
        />
      </div>

      {spend.byFeature.length > 0 ? (
        <ul className="mt-3 space-y-1">
          {spend.byFeature.map((row) => (
            <li key={row.feature} className="flex items-center justify-between text-[11.5px]">
              <span className="text-ink-soft">{row.feature}</span>
              <span className="text-ink-faint">
                {row.calls} × · ${row.cost.toFixed(4)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[11.5px] text-ink-faint">No calls this month.</p>
      )}

      {spend.lastError ? (
        <p className="mt-3 rounded-md border border-amber/25 bg-amber-soft px-2 py-1.5 text-[11px] leading-relaxed text-amber">
          Last error: {spend.lastError.slice(0, 220)}
        </p>
      ) : null}

      <div className="mt-4 space-y-2 border-t border-line pt-3">
        <p className="text-[10.5px] uppercase tracking-wide text-ink-faint">API keys</p>
        {KEY_PROVIDERS.map((entry) => {
          const state = spend.keys[entry.id];
          return (
            <form
              key={entry.id}
              action={saveAiKeyAction}
              className="rounded-md border border-line bg-surface px-2 py-1.5"
            >
              <input type="hidden" name="key_provider" value={entry.id} />
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12.5px] font-medium text-ink">{entry.label}</span>
                <span className="text-[11px] text-ink-faint">
                  {state.masked ? `${state.masked} · ${state.source}` : "not set"}
                </span>
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <input
                  type="password"
                  name="key"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={entry.placeholder}
                  className={fieldClass}
                />
                <button
                  type="submit"
                  name="intent"
                  value="save"
                  className="shrink-0 rounded-md bg-ink px-2.5 py-1 text-[11px] font-medium text-paper hover:bg-ink-soft"
                >
                  Save
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="clear"
                  className="shrink-0 rounded-md border border-line px-2 py-1 text-[11px] text-ink-soft hover:border-line-strong hover:text-ink"
                >
                  Remove
                </button>
              </div>
            </form>
          );
        })}
        <p className="text-[10px] leading-relaxed text-ink-faint">
          Keys go to the macOS login keychain, never to the database. Each provider keeps its own
          model id, so switching does not carry a foreign one across.
        </p>
      </div>

      <form action={setAiSettingsAction} className="mt-4 space-y-2 border-t border-line pt-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
              Provider
            </span>
            <select name="provider" defaultValue={spend.provider} className={fieldClass}>
              <option value="opencode">opencode inference</option>
              <option value="openrouter">OpenRouter</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
              Monthly cap (USD)
            </span>
            <input
              name="cap"
              type="number"
              min="0"
              step="0.5"
              defaultValue={spend.cap}
              className={fieldClass}
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
            Model id for {spend.provider === "openrouter" ? "OpenRouter" : "opencode"}
          </span>
          <input
            name="model"
            list="model-suggestions"
            defaultValue={spend.model}
            placeholder={spend.provider === "openrouter" ? "e.g. deepseek/deepseek-chat-v3.1" : "e.g. glm-5.3"}
            className={fieldClass}
          />
          <datalist id="model-suggestions">
            <option value="glm-5.3" />
            <option value="kimi-k3" />
            <option value="gpt-5.4-mini" />
            <option value="deepseek-chat" />
            <option value="deepseek/deepseek-chat-v3.1" />
            <option value="deepseek/deepseek-r1" />
          </datalist>
          <span className="mt-1 block text-[10.5px] leading-relaxed text-ink-faint">
            Stored against the provider selected above ({spend.models.opencode || "—"} for opencode,{" "}
            {spend.models.openrouter || "—"} for OpenRouter). Paste the exact id your provider lists.
            GPT models use the Responses endpoint; everything else uses chat completions.
          </span>
        </label>

        <label className="block">
          <span className="mb-1 block text-[10.5px] uppercase tracking-wide text-ink-faint">
            Base URL (optional override)
          </span>
          <input
            name="base_url"
            defaultValue={spend.baseUrl}
            placeholder={
              spend.provider === "openrouter"
                ? "https://openrouter.ai/api/v1"
                : "https://opencode.ai/inference"
            }
            className={fieldClass}
          />
        </label>

        <label className="flex items-center gap-2 text-[12.5px] text-ink">
          <input
            type="checkbox"
            name="llm_enabled"
            defaultChecked={spend.enabled}
            className="size-3.5 accent-[var(--color-accent)]"
          />
          Allow AI calls
        </label>
        <button
          type="submit"
          className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
        >
          Save
        </button>
      </form>
    </section>
  );
}
