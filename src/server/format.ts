import { cleanLocale, fmtDate, resolveFormat, type FormatPrefs } from "@/lib/locale";

import { getSettings } from "./settings";

/** Settings keys: format.currency (auto|EUR|GBP|USD|custom), format.currency_symbol, format.dates (auto|dmy|mdy). */
export const FORMAT_KEYS = {
  currency: "format.currency",
  symbol: "format.currency_symbol",
  dates: "format.dates",
} as const;

/** The computer's language, from its environment. Null when it says nothing. */
export function systemLocale(env: Record<string, string | undefined> = process.env): string | null {
  return cleanLocale(env.LC_ALL || env.LC_MESSAGES || env.LANG);
}

export function getFormatPrefs(settings: Record<string, string> = getSettings()): FormatPrefs {
  return resolveFormat({
    systemLocale: systemLocale(),
    currency: settings[FORMAT_KEYS.currency],
    customSymbol: settings[FORMAT_KEYS.symbol],
    dates: settings[FORMAT_KEYS.dates],
  });
}

/** Short date in the person's order, in Irish time as before: "19 Nov 2026" or "Nov 19, 2026". */
export function formatDate(value: Date | number | null | undefined, prefs: FormatPrefs = getFormatPrefs()): string {
  if (value == null) return "—";
  return fmtDate(value, prefs, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" });
}
