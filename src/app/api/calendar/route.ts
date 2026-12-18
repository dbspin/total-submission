import { and, eq, gte, isNotNull } from "drizzle-orm";

import { getDb } from "@/server/db";
import { opportunities } from "@/server/db/schema";

export const dynamic = "force-dynamic";

/** RFC 5545 escaping for TEXT values. */
function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function toIcsTimestamp(date: Date): string {
  return `${date.toISOString().replace(/[-:]/g, "").split(".")[0]}Z`;
}

function fold(line: string): string {
  if (line.length <= 74) return line;
  const chunks: string[] = [];
  let rest = line;
  chunks.push(rest.slice(0, 74));
  rest = rest.slice(74);
  while (rest.length > 0) {
    chunks.push(` ${rest.slice(0, 73)}`);
    rest = rest.slice(73);
  }
  return chunks.join("\r\n");
}

/**
 * A subscribable calendar of every open deadline.
 *
 * Deliberately dumb: no auth, no API cost, and it works on a phone. Subscribe to
 * it once with `webcal://` and deadlines appear alongside everything else.
 */
export async function GET() {
  const now = new Date();
  const db = getDb();

  const rows = db
    .select()
    .from(opportunities)
    .where(
      and(
        eq(opportunities.status, "open"),
        eq(opportunities.archived, false),
        isNotNull(opportunities.closesAt),
        gte(opportunities.closesAt, now),
      ),
    )
    .all();

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Total Submission//Deadlines//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Total Submission — deadlines",
    "X-WR-CALDESC:Funding, publication and residency deadlines tracked by Total Submission",
    "X-WR-TIMEZONE:Europe/Dublin",
  ];

  for (const row of rows) {
    if (!row.closesAt) continue;
    const start = row.closesAt;
    const end = new Date(start.getTime() + 30 * 60_000);
    const description = [
      row.summary ?? "",
      row.deadlineNote ? `Listing says: ${row.deadlineNote}` : "",
      row.confidence < 0.9 ? "Deadline time is inferred — confirm with the funder." : "",
      row.url ?? "",
    ]
      .filter((part) => part.length > 0)
      .join("\n");

    lines.push(
      "BEGIN:VEVENT",
      `UID:${row.id}@total-submission.local`,
      `DTSTAMP:${toIcsTimestamp(now)}`,
      `DTSTART:${toIcsTimestamp(start)}`,
      `DTEND:${toIcsTimestamp(end)}`,
      fold(`SUMMARY:${escapeText(`Deadline: ${row.title}`)}`),
      fold(`DESCRIPTION:${escapeText(description)}`),
      ...(row.url ? [fold(`URL:${row.url}`)] : []),
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "TRIGGER:-P7D",
      "ACTION:DISPLAY",
      "DESCRIPTION:Application deadline in one week",
      "END:VALARM",
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");

  return new Response(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="total-submission.ics"',
      "cache-control": "no-store",
    },
  });
}
