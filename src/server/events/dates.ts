/**
 * Event date parsing.
 *
 * Listings write dates for people, not machines: "Fri 20th Nov - Thu 31st Dec",
 * "December 17 - 20, 2026", "1st - 23rd December 2026", "Sat 12/12/2026 20:00 Uhr",
 * "(10-24 Dec) 11:00-16:00". Every result is an exact instant resolved in the
 * event's own city (Europe/Dublin or Europe/Berlin), so "8pm" means 8pm there.
 *
 * Never `new Date(text)`: it silently turns "Fri 20th Nov" into garbage.
 */

export type ParsedEventDate = {
  start: Date;
  end: Date | null;
  /** No clock time was given: show the day, not "00:00". */
  allDay: boolean;
  /** The year was guessed from today's date. */
  inferredYear: boolean;
};

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, januar: 0, jänner: 0,
  feb: 1, february: 1, februar: 1,
  mar: 2, march: 2, mär: 2, märz: 2, maerz: 2,
  apr: 3, april: 3,
  may: 4, mai: 4,
  jun: 5, june: 5, juni: 5,
  jul: 6, july: 6, juli: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, okt: 9, oktober: 9,
  nov: 10, november: 10,
  dec: 11, december: 11, dez: 11, dezember: 11,
};

const MONTH_PATTERN =
  "jan(?:uary|uar)?|jänner|feb(?:ruary|ruar)?|mar(?:ch)?|märz|mär|maerz|apr(?:il)?|may|mai|jun[ei]?|jul[yi]?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dez(?:ember)?";

const WEEKDAYS =
  /\b(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b\.?,?|\b(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)\b\.?,?/gi;

/** Minutes that `timeZone` is ahead of UTC at a given instant. */
function offsetMinutes(timeZone: string, timestamp: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    timeZoneName: "longOffset",
  }).formatToParts(new Date(timestamp));
  const zone = parts.find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = zone.match(/GMT([+-])(\d{1,2}):?(\d{2})?/);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** Builds an instant from a wall-clock time in `timeZone`. */
export function zonedDate(
  timeZone: string,
  year: number,
  monthIndex: number,
  day: number,
  hour = 0,
  minute = 0,
): Date {
  const naive = Date.UTC(year, monthIndex, day, hour, minute);
  let instant = naive - offsetMinutes(timeZone, naive) * 60_000;
  const corrected = naive - offsetMinutes(timeZone, instant) * 60_000;
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

/** Year, month and day of an instant as seen in `timeZone`. */
export function zonedParts(timeZone: string, date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: get("year"), month: get("month") - 1, day: get("day") };
}

/** "2026-12-14" for an instant, in `timeZone`. */
export function dayKey(timeZone: string, date: Date): string {
  const { year, month, day } = zonedParts(timeZone, date);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

type Clock = { hour: number; minute: number };

/** Every clock time in the text, in order: "11:00", "7.30pm", "8pm", "20 Uhr". */
function findClocks(text: string): Clock[] {
  const clocks: Clock[] = [];
  const pattern =
    /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)|\b(\d{1,2})[:.](\d{2})\b(?:\s*uhr)?|\b(\d{1,2})\s*uhr\b/gi;
  for (const match of text.matchAll(pattern)) {
    if (match[1]) {
      let hour = Number(match[1]);
      const minute = Number(match[2] ?? 0);
      const meridiem = match[3].toLowerCase().replace(/\./g, "");
      if (meridiem === "pm" && hour < 12) hour += 12;
      if (meridiem === "am" && hour === 12) hour = 0;
      if (hour < 24 && minute < 60) clocks.push({ hour, minute });
    } else if (match[4]) {
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      if (hour < 24 && minute < 60) clocks.push({ hour, minute });
    } else if (match[6]) {
      const hour = Number(match[6]);
      if (hour < 24) clocks.push({ hour, minute: 0 });
    }
  }
  return clocks;
}

function stripClocks(text: string): string {
  return text
    .replace(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)/gi, " ")
    .replace(/\b\d{1,2}[:.]\d{2}\b(?:\s*uhr)?/gi, " ")
    .replace(/\b\d{1,2}\s*uhr\b/gi, " ");
}

type DatePart = { day?: number; month?: number; year?: number };

/** Reads one side of a range: "Fri 20th Nov", "December 17", "17", "12/12/2026". */
function readSide(text: string): DatePart {
  const part: DatePart = {};

  const numeric = text.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/);
  if (numeric) {
    // Listings in Ireland and Germany are day-first.
    part.day = Number(numeric[1]);
    part.month = Number(numeric[2]) - 1;
    const year = Number(numeric[3]);
    part.year = year < 100 ? 2000 + year : year;
    return part;
  }

  const month = text.match(new RegExp(`(?:^|[^a-zäöü])(${MONTH_PATTERN})\\.?(?![a-zäöü])`, "i"));
  if (month) {
    const key = month[1].toLowerCase();
    part.month = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
  }
  const year = text.match(/\b(20\d{2})\b/);
  if (year) part.year = Number(year[1]);
  const day = text.replace(/\b20\d{2}\b/g, " ").match(/\b(\d{1,2})\b/);
  if (day) {
    const value = Number(day[1]);
    if (value >= 1 && value <= 31) part.day = value;
  }
  return part;
}

/**
 * Parses a listing's date text into a start (and maybe an end).
 * Returns null when no month can be found — better empty than invented.
 */
export function parseEventDate(
  raw: string,
  timeZone: string,
  now: Date = new Date(),
): ParsedEventDate | null {
  if (!raw) return null;
  const text = raw
    .replace(/\s+/g, " ")
    .replace(/(\d)(st|nd|rd|th)\b/gi, "$1")
    .replace(WEEKDAYS, " ")
    .trim();

  // "15.12.2026" must not be read as the clock time 15:12.
  const numericDates: string[] = [];
  const shielded = text.replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, (match) => {
    numericDates.push(match);
    return ` #${numericDates.length - 1}# `;
  });
  const clocks = findClocks(shielded);
  const dateText = stripClocks(shielded).replace(/#(\d+)#/g, (_, index) => numericDates[Number(index)]);

  // Split a range on a dash or "to"/"until"/"bis" between two date-ish halves.
  const pieces = dateText.split(/\s*(?:–|—|-|\bto\b|\buntil\b|\btill\b|\bbis\b)\s*/i).filter((piece) =>
    /\d|[a-z]{3}/i.test(piece),
  );
  const sides = pieces.map(readSide).filter((side) => side.day !== undefined || side.month !== undefined);
  if (sides.length === 0) return null;

  const first = { ...sides[0] };
  const last = sides.length > 1 ? { ...sides[sides.length - 1] } : null;

  // "1 - 23 December 2026": the left side borrows month and year from the right.
  if (last) {
    if (first.month === undefined) first.month = last.month;
    if (first.year === undefined) first.year = last.year;
    if (last.month === undefined) last.month = first.month;
    if (last.year === undefined) last.year = first.year;
  }
  if (first.month === undefined) return null;
  if (first.day === undefined) first.day = 1;

  const today = zonedParts(timeZone, now);
  const inferredYear = first.year === undefined;
  let startYear = first.year ?? today.year;

  if (first.year === undefined) {
    // A listing is about the future: a date well behind today is next year's.
    const guess = zonedDate(timeZone, startYear, first.month, first.day);
    const endGuess =
      last && last.month !== undefined
        ? zonedDate(timeZone, startYear + (last.month < first.month ? 1 : 0), last.month, last.day ?? 1)
        : guess;
    if (endGuess.getTime() < now.getTime() - 60 * 86_400_000) startYear += 1;
  }

  const startClock = clocks[0];
  const start = zonedDate(
    timeZone,
    startYear,
    first.month,
    first.day,
    startClock?.hour ?? 0,
    startClock?.minute ?? 0,
  );

  let end: Date | null = null;
  if (last && last.month !== undefined) {
    let endYear = last.year ?? startYear;
    if (last.year === undefined && last.month < first.month) endYear += 1;
    const endClock = clocks.length > 1 ? clocks[clocks.length - 1] : null;
    end = zonedDate(
      timeZone,
      endYear,
      last.month,
      last.day ?? 1,
      endClock?.hour ?? 23,
      endClock?.minute ?? 59,
    );
    if (end.getTime() < start.getTime()) end = null;
  } else if (clocks.length > 1) {
    const endClock = clocks[clocks.length - 1];
    end = zonedDate(timeZone, startYear, first.month, first.day, endClock.hour, endClock.minute);
    if (end.getTime() < start.getTime()) end = null;
  }

  return { start, end, allDay: !startClock, inferredYear };
}

/** True when the text holds something that looks like a date. */
export function looksLikeDate(text: string): boolean {
  return (
    new RegExp(`(?:^|[^a-zäöü])(${MONTH_PATTERN})\\.?(?![a-zäöü])`, "i").test(text) ||
    /\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/.test(text)
  );
}
