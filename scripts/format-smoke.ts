/**
 * Smoke test for money and date formats: system-locale defaults, the three
 * currencies and a custom symbol, day-first and month-first dates, price
 * parsing in other currencies, and that settings drive getFormatPrefs.
 *
 *   npx tsx scripts/format-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-format-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { cleanLocale, resolveFormat, fmtMoney, fmtDate, DEFAULT_FORMAT } = await import("../src/lib/locale");
const { getFormatPrefs, systemLocale, FORMAT_KEYS } = await import("../src/server/format");
const { setSetting } = await import("../src/server/settings");
const { parsePrice } = await import("../src/server/events/score");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

ensureDataDirs();
getDb();

const day = new Date(Date.UTC(2026, 10, 19, 12));
const dateOpts = { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Dublin" } as const;

/* ---- locale detection ---- */
check("en_GB.UTF-8 becomes en-GB", cleanLocale("en_GB.UTF-8") === "en-GB");
check("C and POSIX say nothing", cleanLocale("C") === null && cleanLocale("POSIX") === null && cleanLocale("") === null);
check("no environment keeps the old Irish look", resolveFormat({ systemLocale: systemLocale({}) }).symbol === "€");

/* ---- currency ---- */
const gb = resolveFormat({ systemLocale: "en-GB" });
const us = resolveFormat({ systemLocale: "en-US" });
const ie = resolveFormat({ systemLocale: "en-IE" });
check("auto follows the system: GB pound, US dollar, IE euro", gb.symbol === "£" && us.symbol === "$" && ie.symbol === "€");
check("a chosen currency beats the system", resolveFormat({ systemLocale: "en-US", currency: "GBP" }).symbol === "£");
check("custom symbol used", resolveFormat({ currency: "custom", customSymbol: "kr" }).symbol === "kr");
check("custom without a symbol falls back", resolveFormat({ systemLocale: "en-IE", currency: "custom" }).symbol === "€");
check("junk currency falls back to auto", resolveFormat({ systemLocale: "en-GB", currency: "XXX" }).symbol === "£");
check("money: whole and cents", fmtMoney(1500, ie) === "€1,500" && fmtMoney(12.5, gb) === "£12.50" && fmtMoney(12, ie, { decimals: true }) === "€12.00");
check("money: lettered symbol gets a space", fmtMoney(15, resolveFormat({ currency: "custom", customSymbol: "kr" })) === "kr 15");

/* ---- dates ---- */
const dmy = fmtDate(day, resolveFormat({ dates: "dmy" }), dateOpts);
const mdy = fmtDate(day, resolveFormat({ dates: "mdy" }), dateOpts);
check("day first", dmy === "19 Nov 2026", dmy);
check("month first", mdy === "Nov 19, 2026", mdy);
check("auto follows the locale", fmtDate(day, us, dateOpts) === mdy && fmtDate(day, gb, dateOpts) === "19 Nov 2026");
check("default format unchanged for Irish users", fmtDate(day, DEFAULT_FORMAT, dateOpts) === "19 Nov 2026");

/* ---- prices written in other currencies ---- */
check("parsePrice reads £ and $", parsePrice("Tickets £12") === 12 && parsePrice("$8.50 at the door") === 8.5);
check("parsePrice reads codes", parsePrice("15 GBP") === 15 && parsePrice("9 USD") === 9 && parsePrice("12,50 EUR") === 12.5);
check("parsePrice still reads free and euro", parsePrice("Eintritt frei") === 0 && parsePrice("from €8, €12") === 8);

/* ---- settings drive it, and are additive ---- */
const before = getFormatPrefs();
check("no settings stored gives a working default", before.symbol.length > 0 && before.locale.length > 0);
setSetting(FORMAT_KEYS.currency, "GBP");
setSetting(FORMAT_KEYS.dates, "mdy");
const after = getFormatPrefs();
check("saved settings are read", after.symbol === "£" && after.dateOrder === "mdy");
setSetting(FORMAT_KEYS.currency, "custom");
setSetting(FORMAT_KEYS.symbol, "CHF");
check("custom symbol saved", getFormatPrefs().symbol === "CHF");

closeDb();
console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
