/**
 * Deadline date parsing.
 *
 * Funders publish deadlines as local wall-clock times ("20 Nov at 5 pm"). Those
 * must become exact instants, so every parse is resolved against Europe/Dublin —
 * which is UTC+1 in summer and UTC+0 in winter. Getting this wrong is the
 * difference between an on-time application and a late one.
 */

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

/** Minutes that Europe/Dublin is ahead of UTC at a given instant. */
function dublinOffsetMinutes(timestamp: number): number {
  const formatted = new Intl.DateTimeFormat("en-IE", {
    timeZone: "Europe/Dublin",
    timeZoneName: "longOffset",
  }).formatToParts(new Date(timestamp));

  const zone = formatted.find((part) => part.type === "timeZoneName")?.value ?? "GMT";
  const match = zone.match(/GMT([+-])(\d{1,2}):?(\d{2})?/);
  if (!match) return 0; // plain "GMT"
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
}

/** Builds an instant from a Dublin wall-clock date/time. */
export function dublinDate(
  year: number,
  monthIndex: number,
  day: number,
  hour = 17,
  minute = 0,
): Date {
  const naive = Date.UTC(year, monthIndex, day, hour, minute);
  let instant = naive - dublinOffsetMinutes(naive) * 60_000;
  // Re-check once: the first guess can land on the other side of a DST change.
  const corrected = naive - dublinOffsetMinutes(instant) * 60_000;
  if (corrected !== instant) instant = corrected;
  return new Date(instant);
}

/** Parses "5 pm", "5.30pm", "12.00 pm", "17:00". Defaults to 17:00. */
export function parseTimeOfDay(text: string): { hour: number; minute: number; found: boolean } {
  const match = text.match(/\b(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)\b/i);
  if (match) {
    let hour = Number(match[1]);
    const minute = Number(match[2] ?? 0);
    const meridiem = match[3].toLowerCase();
    if (meridiem === "pm" && hour < 12) hour += 12;
    if (meridiem === "am" && hour === 12) hour = 0;
    return { hour, minute, found: true };
  }
  const clock = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (clock) {
    return { hour: Number(clock[1]), minute: Number(clock[2]), found: true };
  }
  return { hour: 17, minute: 0, found: false };
}

/**
 * Parses a date like "19 Nov", "17 Dec 2026" or "Nov 2026".
 * A missing year is inferred forward — a deadline is never in the past, so a
 * date more than 45 days behind today belongs to next year.
 */
export function parseLooseDate(
  text: string,
  now: Date = new Date(),
): { date: Date | null; inferredYear: boolean; hasTime: boolean } {
  const monthMatch = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i);
  const dayMatch = text.match(/\b(\d{1,2})\b(?!\s*(?:am|pm)\b)/);
  const yearMatch = text.match(/\b(20\d{2})\b/);

  if (!monthMatch) return { date: null, inferredYear: false, hasTime: false };

  const monthIndex = MONTHS[monthMatch[1].toLowerCase()];
  const day = dayMatch ? Number(dayMatch[1]) : 1;
  const time = parseTimeOfDay(text);

  const nowDublinYear = Number(
    new Intl.DateTimeFormat("en-IE", { timeZone: "Europe/Dublin", year: "numeric" }).format(now),
  );

  let year = yearMatch ? Number(yearMatch[1]) : nowDublinYear;
  let candidate = dublinDate(year, monthIndex, day, time.hour, time.minute);

  if (!yearMatch) {
    const cutoff = now.getTime() - 45 * 86_400_000;
    if (candidate.getTime() < cutoff) {
      year += 1;
      candidate = dublinDate(year, monthIndex, day, time.hour, time.minute);
    }
  }

  return { date: candidate, inferredYear: !yearMatch, hasTime: time.found };
}

/** Confidence for a parsed deadline: certainty falls with every assumption made. */
export function deadlineConfidence(parsed: {
  date: Date | null;
  inferredYear: boolean;
  hasTime: boolean;
}): number {
  if (!parsed.date) return 0.4;
  let score = 1;
  if (parsed.inferredYear) score -= 0.15;
  if (!parsed.hasTime) score -= 0.15;
  return Math.round(score * 100) / 100;
}
