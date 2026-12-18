/**
 * Dry-run one event listing against the live site without touching the
 * database. robots.txt is checked first, exactly as the scheduled run does.
 *
 *   npx tsx scripts/events-dry.ts events-dublin-city
 *   npx tsx scripts/events-dry.ts events-berlin-de --max 30
 *   npx tsx scripts/events-dry.ts all
 */
import { SEED_EVENT_LISTINGS } from "../src/server/db/seed-data";
import { CITY_TIME_ZONES, classifyEvent } from "../src/server/events/classify";
import { getEventAdapter } from "../src/server/events/registry";
import { fetchDocument } from "../src/server/scrapers/http";
import { robotsAllows } from "../src/server/scrapers/robots";

const target = process.argv[2] ?? "all";
const maxArg = process.argv.indexOf("--max");
const max = maxArg > -1 ? Number(process.argv[maxArg + 1]) : 15;

const listings =
  target === "all" ? SEED_EVENT_LISTINGS : SEED_EVENT_LISTINGS.filter((listing) => listing.id === target);
if (listings.length === 0) {
  console.error(`No listing "${target}". Available: ${SEED_EVENT_LISTINGS.map((l) => l.id).join(", ")}`);
  process.exit(1);
}

for (const listing of listings) {
  const adapter = getEventAdapter(listing.adapterKey)!;
  const config = { ...(adapter.defaultConfig ?? {}), city: listing.city };
  const timeZone = CITY_TIME_ZONES[listing.city];
  const now = new Date();
  const listUrl = listing.listUrl ?? listing.url;
  const pages = adapter.pages ? adapter.pages(listUrl, config, now) : [listUrl];

  console.log(`\n=== ${listing.name} (${adapter.key}, ${pages.length} page${pages.length > 1 ? "s" : ""})`);
  const rows = [];
  for (const page of pages) {
    const permission = await robotsAllows(page);
    if (!permission.allowed) {
      console.log(`  ✗ ${page} — ${permission.reason}`);
      continue;
    }
    try {
      const result = await fetchDocument(page);
      const parsed = adapter.parse(result.body, { url: page, city: listing.city, timeZone, config, now });
      console.log(`  ✓ ${page} — ${result.body.length} bytes, ${parsed.length} events`);
      rows.push(...parsed);
    } catch (error) {
      console.log(`  ✗ ${page} — ${(error as Error).message}`);
    }
  }

  const day = (value: Date | null | undefined) =>
    value
      ? new Intl.DateTimeFormat("en-GB", {
          timeZone,
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        }).format(value)
      : "—";

  console.table(
    rows.slice(0, max).map((row) => ({
      title: row.title.slice(0, 42),
      starts: day(row.startsAt),
      ends: row.endsAt ? day(row.endsAt) : "",
      venue: (row.venue ?? "—").slice(0, 28),
      kind: classifyEvent(row),
      free: row.free ? "free" : "",
    })),
  );
}
