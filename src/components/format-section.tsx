import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, SettingsCard, inputClass, labelClass } from "@/components/settings-ui";
import { fmtDate, fmtMoney } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { saveFormatSettingsAction } from "@/server/actions";
import { FORMAT_KEYS, getFormatPrefs } from "@/server/format";
import { getSettings } from "@/server/settings";

/** Settings → Money and dates: label amounts and order dates the way the person is used to. */
export function FormatSection() {
  const settings = getSettings();
  const prefs = getFormatPrefs(settings);
  const sample = fmtDate(new Date(Date.UTC(2026, 10, 19, 12)), prefs, { day: "numeric", month: "short", year: "numeric" });
  const currency = settings[FORMAT_KEYS.currency] ?? "auto";
  const dates = settings[FORMAT_KEYS.dates] ?? "auto";
  const symbol = settings[FORMAT_KEYS.symbol] ?? "";

  return (
    <SettingsCard
      title="Money and dates"
      section="format"
      blurb={`Which symbol goes on amounts, and which way round dates are written. Amounts are only labelled, never converted, and nothing already saved changes. Now showing ${fmtMoney(1500, prefs)} and ${sample}.`}
    >
      <AutoSaveForm action={saveFormatSettingsAction} className="mt-4 space-y-4">
        <ChoiceGroup legend="Currency">
          {[
            { value: "auto", label: `From this computer (${prefs.currency ?? prefs.symbol})` },
            { value: "EUR", label: "Euro €" },
            { value: "GBP", label: "Pound £" },
            { value: "USD", label: "Dollar $" },
            { value: "custom", label: "My own symbol" },
          ].map((option) => (
            <Choice key={option.value} type="radio" name="currency" value={option.value} checked={currency === option.value}>
              {option.label}
            </Choice>
          ))}
        </ChoiceGroup>
        <div>
          <label htmlFor="format_symbol" className={labelClass}>Own symbol (used with “My own symbol”)</label>
          <input spellCheck={false} autoCorrect="off" autoCapitalize="off"
            id="format_symbol"
            name="currency_symbol"
            type="text"
            maxLength={4}
            placeholder="kr, CHF, ₹"
            defaultValue={symbol}
            data-server={symbol}
            className={cn(inputClass, "mt-1.5 max-w-40")}
          />
        </div>
        <ChoiceGroup legend="Dates">
          {[
            { value: "auto", label: "From this computer" },
            { value: "dmy", label: "Day first (19 Nov 2026)" },
            { value: "mdy", label: "Month first (Nov 19, 2026)" },
          ].map((option) => (
            <Choice key={option.value} type="radio" name="dates" value={option.value} checked={dates === option.value}>
              {option.label}
            </Choice>
          ))}
        </ChoiceGroup>
      </AutoSaveForm>
    </SettingsCard>
  );
}
