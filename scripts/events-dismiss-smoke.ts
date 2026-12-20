/**
 * Smoke test for dismissing events and folding a film's days into one row, in a
 * throwaway database with a fake network:
 *  - a film listed on several day pages becomes one event (first to last showing)
 *  - a dismissed event leaves the lists, the counts and Focus, and stays gone
 *    when its listing is read again
 *  - Restore brings it back; dismissing takes the star off
 *
 *   npx tsx scripts/events-dismiss-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-events-dismiss-"));
process.env.TOTAL_SUBMISSION_DATA_DIR ??= dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR ??= path.join(dir, "docs");

const { getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { events, sources } = await import("../src/server/db/schema");
const { runEventSource } = await import("../src/server/events/run");
const { dismissedEventCount, eventCityCounts, listEvents } = await import("../src/server/queries");
const { setEventDismissed } = await import("../src/server/events/dismiss");
const { eq } = await import("drizzle-orm");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

ensureDataDirs();
const db = getDb();

// The fake network starts on the real "today" so the fortnight of day pages is in the window.
const now = new Date();
const dayPage = (date: string, films: Array<[string, string, string]>) =>
  `<div class="current-date"><h2>${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`))}</h2></div>` +
  films
    .map(
      ([title, slug, time]) =>
        `<article class="screening-card"><h3 class="screening-card__title">${title}</h3>
         <span class="screening-card__time">${time}</span>
         <a class="button" href="/films/${slug}?date=${date}">Learn more</a></article>`,
    )
    .join("");

const fakeFetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
  const date = new URL(url).searchParams.get("date") ?? "";
  const first = new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
  const second = new Date(now.getTime() + 5 * 86_400_000).toISOString().slice(0, 10);
  const body =
    date === first
      ? dayPage(date, [["Invented Picture", "invented-picture", "19:00"]])
      : date === second
        ? dayPage(date, [
            ["Invented Picture", "invented-picture", "15:30"],
            ["Another Invention", "another-invention", "21:00"],
          ])
        : dayPage(date || first, []);
  return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
}) as typeof fetch;

const source = () => db.select().from(sources).where(eq(sources.id, "events-ifi")).get()!;

const first = await runEventSource(source(), { force: true, fetchImpl: fakeFetch });
check("listing read", first.status === "ok", JSON.stringify(first));
const rows = db.select().from(events).all();
check("one row per film, however many days", rows.length === 2, String(rows.length));
const picture = rows.find((row) => row.title === "Invented Picture")!;
check(
  "a film runs from its first showing to its last",
  !!picture.startsAt && !!picture.endsAt && picture.endsAt.getTime() - picture.startsAt.getTime() > 2 * 86_400_000,
);

const visible = () => listEvents({ when: "all", city: "all" }, now).map((row) => row.title);
check("both films listed", visible().length === 2);
const before = eventCityCounts(now).dublin ?? 0;

db.update(events).set({ starred: true }).where(eq(events.id, picture.id)).run();
setEventDismissed(picture.id, true);
check("dismissed event leaves the list", !visible().includes("Invented Picture") && visible().length === 1);
check("…and the city counts", (eventCityCounts(now).dublin ?? 0) === before - 1);
check("…and the star is taken off", db.select().from(events).where(eq(events.id, picture.id)).get()!.starred === false);
check(
  "…and shows in the Dismissed view",
  listEvents({ when: "all", city: "all", dismissedOnly: true }, now).map((row) => row.title).join() === "Invented Picture" &&
    dismissedEventCount(now) === 1,
);

await runEventSource(source(), { force: true, fetchImpl: fakeFetch });
check("stays dismissed when the listing is read again", !visible().includes("Invented Picture"));
check("still one row for it", db.select().from(events).all().length === 2);

setEventDismissed(picture.id, false);
check("Restore brings it back", visible().includes("Invented Picture") && dismissedEventCount(now) === 0);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nevents-dismiss-smoke: all checks passed");
