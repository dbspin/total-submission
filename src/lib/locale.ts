/**
 * Display formats for money and dates. Pure functions, safe in server and
 * client code; the person's choice is read by src/server/format.ts.
 *
 * Amounts are only labelled (€, £, $ or the person's own symbol). They are
 * never converted between currencies, and stored values never change.
 */

export const CURRENCY_CHOICES = ["EUR", "GBP", "USD"] as const;
export type CurrencyChoice = "auto" | (typeof CURRENCY_CHOICES)[number] | "custom";
export type DateChoice = "auto" | "dmy" | "mdy";

/** What the app has resolved the choices to, ready to format with. */
export type FormatPrefs = {
  /** Locale used for numbers and for dates when the order is "auto". */
  locale: string;
  /** ISO code, or null when a custom symbol is used. */
  currency: string | null;
  /** Symbol shown before an amount. */
  symbol: string;
  dateOrder: "locale" | "dmy" | "mdy";
};

/** The look the app had before this was a setting: Irish, euro, day first. */
export const DEFAULT_FORMAT: FormatPrefs = { locale: "en-IE", currency: "EUR", symbol: "€", dateOrder: "locale" };

const SYMBOLS: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };

export function symbolFor(code: string): string {
  return SYMBOLS[code] ?? code;
}

/** "en_GB.UTF-8" → "en-GB". Null for nothing usable ("C", "POSIX", junk). */
export function cleanLocale(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const base = raw.split(".")[0].split("@")[0].replace(/_/g, "-").trim();
  if (!base || base === "C" || base === "POSIX") return null;
  try {
    return Intl.getCanonicalLocales(base)[0] ?? null;
  } catch {
    return null;
  }
}

/** Currency a locale most likely uses, limited to the ones we offer. */
export function currencyForLocale(locale: string): string {
  const region = locale.split("-").find((part) => /^[A-Z]{2}$/.test(part));
  if (region === "GB") return "GBP";
  if (region === "US") return "USD";
  return "EUR";
}

/** Turn the saved choices into something to format with. */
export function resolveFormat(input: {
  systemLocale?: string | null;
  currency?: string;
  customSymbol?: string;
  dates?: string;
}): FormatPrefs {
  const locale = cleanLocale(input.systemLocale) ?? DEFAULT_FORMAT.locale;
  const choice = input.currency ?? "auto";
  const custom = (input.customSymbol ?? "").trim().slice(0, 4);
  let currency: string | null;
  let symbol: string;
  if (choice === "custom" && custom) {
    currency = null;
    symbol = custom;
  } else {
    currency = (CURRENCY_CHOICES as readonly string[]).includes(choice) ? choice : currencyForLocale(locale);
    symbol = symbolFor(currency);
  }
  const dateOrder = input.dates === "dmy" || input.dates === "mdy" ? input.dates : "locale";
  return { locale, currency, symbol, dateOrder };
}

export function dateLocale(prefs: FormatPrefs): string {
  return prefs.dateOrder === "dmy" ? "en-GB" : prefs.dateOrder === "mdy" ? "en-US" : prefs.locale;
}

/** Format a date or time with Intl options, in the person's date order. */
export function fmtDate(value: Date | number, prefs: FormatPrefs, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(dateLocale(prefs), options).format(value);
}

/** "€1,500", "£12.50", "$15", or "kr 15" with a custom symbol. Not converted. */
export function fmtMoney(amount: number, prefs: FormatPrefs, options: { decimals?: boolean } = {}): string {
  const digits = options.decimals ? 2 : Number.isInteger(amount) ? 0 : 2;
  const number = new Intl.NumberFormat(prefs.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
    amount,
  );
  const sep = /[A-Za-z]$/.test(prefs.symbol) ? " " : "";
  return `${prefs.symbol}${sep}${number}`;
}

/** Symbols and codes that can sit in front of or behind a price in text. */
export const PRICE_SYMBOLS = "€£$";
