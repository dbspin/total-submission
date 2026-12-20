import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, inputClass, labelClass } from "@/components/settings-ui";
import { cn } from "@/lib/utils";
import { saveAiKeyAction, setAiSettingsAction } from "@/server/actions";
import { spendSummary, type SpendSummary } from "@/server/llm/client";
import { PROVIDERS, PROVIDER_IDS, type LlmProvider } from "@/server/llm/providers";

/** One key box. Keys go straight to the Keychain and are never shown again. */
function KeyForm({
  id,
  state,
  returnTo,
}: {
  id: LlmProvider;
  state?: SpendSummary["keys"][LlmProvider];
  returnTo?: "welcome";
}) {
  const entry = PROVIDERS[id];
  return (
    <form action={saveAiKeyAction} className="rounded-md border border-line bg-surface px-2 py-1.5">
      <input type="hidden" name="key_provider" value={id} />
      {returnTo ? <input type="hidden" name="return_to" value={returnTo} /> : null}
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink">{entry.label}</span>
        <span className="text-[11px] text-ink-faint">
          {state?.masked ? `${state.masked} · ${state.source}` : "not set"}
        </span>
      </div>
      <div className="mt-1.5 flex gap-1.5">
        <input
          type="password"
          name="key"
          autoComplete="off"
          spellCheck={false}
          aria-label={`${entry.label} API key`}
          placeholder={entry.keyHint}
          className={inputClass}
        />
        <button
          type="submit"
          name="intent"
          value="save"
          className="shrink-0 rounded-md bg-ink px-2.5 py-1 text-[11px] font-medium text-paper hover:bg-ink-soft"
        >
          Save
        </button>
        {state?.masked ? (
          <button
            type="submit"
            name="intent"
            value="clear"
            className="shrink-0 rounded-md border border-line px-2 py-1 text-[11px] text-ink-soft hover:border-line-strong hover:text-ink"
          >
            Remove
          </button>
        ) : null}
      </div>
    </form>
  );
}

/**
 * All that shows before a key exists: a closed line that opens to the key boxes,
 * in Settings and at the end of first-run setup.
 */
export function AiKeyEntry({ returnTo }: { returnTo?: "welcome" }) {
  return (
    <details id="ai" className="card scroll-mt-24 p-5 lg:col-span-2">
      <summary className="cursor-pointer text-[13px] text-ink-soft">
        Optional: add an API key for AI help
      </summary>
      <p className="mt-2 text-[11.5px] leading-relaxed text-ink-faint">
        With a key of your own the app can help draft and check applications. You are told where your
        text goes before anything is sent. Keys are kept in the macOS login keychain. Choose the
        service your key is from; for a custom one, set its base URL and model afterwards in Settings.
      </p>
      <div className="mt-3 space-y-2">
        {PROVIDER_IDS.map((id) => (
          <KeyForm key={id} id={id} returnTo={returnTo} />
        ))}
      </div>
    </details>
  );
}

/** AI settings, cap and spend. Only the key entry shows until a key exists. */
export function AiSpendSection() {
  const spend = spendSummary();
  if (!spend.anyKey) return <AiKeyEntry />;

  const current = PROVIDERS[spend.provider];
  const pct = spend.cap > 0 ? Math.min(100, (spend.monthSpend / spend.cap) * 100) : 100;
  const needs = !spend.hasKey
    ? `Add a ${current.label} key, or choose a provider you have a key for.`
    : !spend.model
      ? "Set a model id to finish."
      : spend.provider === "custom" && !spend.baseUrl
        ? "Set the base URL to finish, e.g. https://api.example.com/v1."
        : null;

  return (
    <section id="ai" className="card scroll-mt-24 p-5 lg:col-span-2">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">AI</h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
            {needs ?? `Using ${current.label}.`} Calls happen only when you ask for them.
          </p>
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide",
            spend.enabled && !needs
              ? "border-accent/30 bg-accent-soft text-accent-strong"
              : "border-line bg-surface-muted text-ink-faint",
          )}
        >
          {spend.enabled && !needs ? "On" : "Off"}
        </span>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="readout text-3xl leading-none text-ink">${spend.monthSpend.toFixed(2)}</span>
        <span className="text-[12px] text-ink-faint">
          of ${spend.cap.toFixed(2)} this month · {spend.monthCalls} call{spend.monthCalls === 1 ? "" : "s"}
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
        {PROVIDER_IDS.map((id) => (
          <KeyForm key={id} id={id} state={spend.keys[id]} />
        ))}
        <p className="text-[10px] leading-relaxed text-ink-faint">
          Keys go to the macOS login keychain, never to the database or the sync folder. Removing the
          last one hides every AI feature.
        </p>
      </div>

      <AutoSaveForm action={setAiSettingsAction} className="mt-4 space-y-4 border-t border-line pt-3">
        <Choice name="llm_enabled" checked={spend.enabled}>
          Allow AI calls
        </Choice>
        <ChoiceGroup legend="Provider">
          {PROVIDER_IDS.map((id) => (
            <Choice key={id} type="radio" name="provider" value={id} checked={spend.provider === id}>
              {PROVIDERS[id].label}
            </Choice>
          ))}
        </ChoiceGroup>

        <div className="grid gap-3 md:grid-cols-3">
          <label className="block">
            <span className={cn(labelClass, "mb-1 block")}>Monthly cap (USD)</span>
            <input
              name="cap"
              type="number"
              min="0"
              step="0.5"
              defaultValue={spend.cap}
              data-server={String(spend.cap)}
              className={inputClass}
            />
          </label>
          <label className="block">
            <span className={cn(labelClass, "mb-1 block")}>Model id for {current.label}</span>
            <input type="hidden" name="model_for" value={spend.provider} />
            <input
              name="model"
              type="text"
              defaultValue={spend.model}
              data-server={spend.model}
              data-commit="blur"
              placeholder={current.modelHint}
              className={inputClass}
            />
          </label>
          {spend.provider !== "anthropic" ? (
            <label className="block">
              <span className={cn(labelClass, "mb-1 block")}>
                Base URL{spend.provider === "custom" ? "" : " (optional)"}
              </span>
              <input
                name="base_url"
                type="url"
                defaultValue={spend.baseUrl}
                data-server={spend.baseUrl}
                data-commit="blur"
                placeholder={current.baseUrl || "https://api.example.com/v1"}
                className={inputClass}
              />
            </label>
          ) : null}
        </div>
        <p className="text-[11.5px] leading-relaxed text-ink-faint">
          Each provider keeps its own model id and base URL. Paste the exact id your provider lists. A
          custom service must speak the OpenAI chat completions format and use https (http is allowed
          for this computer only). A cap of 0 stops all calls. Where a service reports no price, the
          cost shown is an estimate.
        </p>
      </AutoSaveForm>
    </section>
  );
}
