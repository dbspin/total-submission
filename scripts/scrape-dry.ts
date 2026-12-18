/**
 * Dry-run a scraper against the live site without touching the database.
 *
 *   npx tsx scripts/scrape-dry.ts arts_council
 *   npx tsx scripts/scrape-dry.ts screen_ireland
 */
import { getAdapter } from "../src/server/scrapers/registry";

const key = process.argv[2] ?? "arts_council";
const adapter = getAdapter(key);

if (!adapter) {
  console.error(`No adapter registered for "${key}"`);
  process.exit(1);
}

const response = await adapter.fetch({});
console.log(`${adapter.label}: ${response.html.length} bytes, notModified=${response.notModified}`);

const items = adapter.parse(response.html, "");
console.log(`${items.length} opportunities parsed\n`);

const rows = items
  .sort((a, b) => (a.closesAt?.getTime() ?? Infinity) - (b.closesAt?.getTime() ?? Infinity))
  .map((item) => ({
    title: item.title.slice(0, 46),
    status: item.status,
    closes: item.closesAt ? item.closesAt.toISOString().slice(0, 16).replace("T", " ") : "—",
    conf: item.confidence,
    note: (item.deadlineNote ?? "").slice(0, 22),
  }));

console.table(rows);

const withDates = items.filter((item) => item.closesAt);
const shaky = withDates.filter((item) => item.confidence < 0.8).length;

console.log(
  `with deadlines: ${withDates.length} · catalogue-only: ${items.length - withDates.length} · low confidence (dated): ${shaky}`,
);
