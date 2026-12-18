import { fmtDate, fmtMoney } from "@/lib/locale";
import { cn } from "@/lib/utils";
import { saveFormatSettingsAction } from "@/server/actions";
import { FORMAT_KEYS, getFormatPrefs } from "@/server/format";
import { getSettings } from "@/server/settings";

const inputClass =
  "block w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none";
const labelClass = "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";

/** Settings → Money and dates: label amounts and order dates the way the person is used to. */
export function FormatSection() {
  const settings = getSettings();
  const prefs = getFormatPrefs(settings);
  const sample = fmtDate(new Date(Date.UTC(2026, 10, 19, 12)), prefs, { day: "numeric", month: "short", year: "numeric" });

  return (
    <section className="card p-5" data-section="format">
      <h2 className="font-serif text-sm font-semibold text-ink">Money and dates</h2>
      <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
        Which symbol goes on amounts, and which way round dates are written. Amounts are only labelled,
        never converted, and nothing already saved changes. Now showing {fmtMoney(1500, prefs)} and {sample}.
      </p>
      <form action={saveFormatSettingsAction} className="mt-4 space-y-4">
        <div>
          <label htmlFor="format_currency" className={labelClass}>Currency</label>
          <select
            id="format_currency"
            name="currency"
            defaultValue={settings[FORMAT_KEYS.currency] ?? "auto"}
            className={cn(inputClass, "mt-1.5")}
          >
            <option value="auto">From this computer ({prefs.currency ?? prefs.symbol})</option>
            <option value="EUR">Euro (€)</option>
            <option value="GBP">Pound (£)</option>
            <option value="USD">Dollar ($)</option>
            <option value="custom">My own symbol…</option>
          </select>
        </div>
        <div>
          <label htmlFor="format_symbol" className={labelClass}>Own symbol (used when “My own symbol” is picked)</label>
          <input
            id="format_symbol"
            name="currency_symbol"
            maxLength={4}
            placeholder="kr, CHF, ₹"
            defaultValue={settings[FORMAT_KEYS.symbol] ?? ""}
            className={cn(inputClass, "mt-1.5")}
          />
        </div>
        <div>
          <label htmlFor="format_dates" className={labelClass}>Dates</label>
          <select
            id="format_dates"
            name="dates"
            defaultValue={settings[FORMAT_KEYS.dates] ?? "auto"}
            className={cn(inputClass, "mt-1.5")}
          >
            <option value="auto">From this computer</option>
            <option value="dmy">Day first (19 Nov 2026)</option>
            <option value="mdy">Month first (Nov 19, 2026)</option>
          </select>
        </div>
        <button
          type="submit"
          className="rounded-md bg-pink px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:brightness-95"
        >
          Save
        </button>
      </form>
    </section>
  );
}
