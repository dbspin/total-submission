/**
 * Smoke test for My places: cleaning, packs, sources, the generic feed reader
 * (RSS, Atom, iCal), robots.txt, and failure flagging, in a throwaway
 * database with a fake network.
 *
 *   npx tsx scripts/places-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-places-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { events, jobs, notifications, opportunities, sources } = await import("../src/server/db/schema");
const { cleanPlace, parsePack, buildPack, cleanUrl } = await import("../src/lib/places");
const store = await import("../src/server/places/store");
const { parseFeed, filterByWords } = await import("../src/server/feeds/feed");
const { runSource } = await import("../src/server/scrapers/run");
const { runJobBoard } = await import("../src/server/jobs/run");
const { runEventSource } = await import("../src/server/events/run");
const { isSyncedSetting } = await import("../src/server/sync/engine");
const { eq } = await import("drizzle-orm");
const { readFileSync } = await import("node:fs");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

ensureDataDirs();
getDb();

/* ---- the gate ---- */
check("https link accepted", cleanUrl("https://example.org/jobs") !== null);
check("javascript: refused", cleanUrl("javascript:alert(1)") === null);
check("file: refused", cleanUrl("file:///etc/passwd") === null);
check("localhost refused", cleanUrl("http://localhost:4317/api") === null);
check("LAN address refused", cleanUrl("http://192.168.1.5/feed") === null && cleanUrl("http://10.0.0.1/") === null);
check("credentials in URL refused", cleanUrl("https://user:pw@example.org/") === null);
check("place needs a country code", cleanPlace({ name: "Nowhere", country: "Atlantis" }) === null);
const dirty = cleanPlace({
  name: "  Chicago\u0000 ",
  country: "us",
  links: [
    { kind: "jobs", url: "https://example.org/jobs.rss", feedUrl: "https://example.org/jobs.rss" },
    { kind: "jobs", url: "ftp://example.org/x" },
    { kind: "bogus", url: "https://example.org/y" },
  ],
});
check("name and country cleaned", dirty?.place.name === "Chicago" && dirty.place.country === "US");
check("bad links dropped", dirty?.place.links.length === 1 && (dirty?.problems.length ?? 0) === 2);
check("id is a slug", dirty?.place.id === "chicago-us");

/* ---- packs ---- */
check("not a pack", !parsePack('{"format":"other"}').ok && !parsePack("nope").ok);
const examplePack = parsePack(readFileSync("packs/example-pack.json", "utf8"));
check("shipped example pack parses", examplePack.ok && examplePack.example && examplePack.places.length >= 2);
check("example pack has no personal data", !/@|gmail|icloud/i.test(readFileSync("packs/example-pack.json", "utf8")));

/* ---- sources ---- */
const chicago = dirty!.place;
store.upsertPlace({
  ...chicago,
  searchWords: "film, art",
  links: [
    ...chicago.links,
    { id: "f1", kind: "funding", label: "Chicago grants", url: "https://grants.example.org/", feedUrl: "https://grants.example.org/feed.xml" },
    { id: "e1", kind: "events", label: "Chicago calendar", url: "https://events.example.org/", feedUrl: "https://events.example.org/cal.ics" },
    { id: "p1", kind: "training", label: "No feed here", url: "https://learn.example.org/" },
  ],
});
let rows = getDb().select().from(sources).all().filter((s) => s.id.startsWith("place:"));
check("one source per link", rows.length === 4, String(rows.length));
check("kinds map", rows.some((r) => r.kind === "job_board") && rows.some((r) => r.kind === "funder") && rows.some((r) => r.kind === "event_listing") && rows.some((r) => r.kind === "training"));
check("link without feed is manual", rows.find((r) => r.id === "place:chicago-us:p1")?.adapterKey === null);
check("feed link gets an adapter", rows.find((r) => r.id === "place:chicago-us:f1")?.adapterKey === "place_feed");
check("country follows the place", rows.every((r) => r.country === "US"));
check("places sync between computers", isSyncedSetting("places.list"));

const merged = store.mergePlaces([{ ...chicago, links: [{ id: "x", kind: "jobs", label: "Again", url: chicago.links[0].url }] }]);
check("importing a known link changes nothing", merged.addedLinks === 0 && merged.addedPlaces === 0);
const again = store.mergePlaces(examplePack.ok ? examplePack.places : []);
const twice = store.mergePlaces(examplePack.ok ? examplePack.places : []);
check("example pack adds places once", again.addedPlaces >= 2 && twice.addedPlaces === 0 && twice.addedLinks === 0);

/* ---- the reader ---- */
const rss = `<?xml version="1.0"?><rss version="2.0"><channel>
<item><title>Film grant for new makers</title><link>https://grants.example.org/a</link><description><![CDATA[<p>Money for <b>film</b> work</p>]]></description><pubDate>Mon, 02 Dec 2026 10:00:00 GMT</pubDate><guid>a</guid></item>
<item><title>Bake sale</title><link>https://grants.example.org/b</link><description>Cakes</description></item>
</channel></rss>`;
const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Atom call</title><link rel="alternate" href="/call/1"/><id>tag:1</id><updated>2026-12-01T10:00:00Z</updated><summary>Art residency</summary></entry></feed>`;
check("RSS read", parseFeed(rss, "https://grants.example.org/feed.xml").length === 2);
check("html stripped", parseFeed(rss, "https://x.org/")[0].summary === "Money for film work");
check("Atom read, relative link resolved", parseFeed(atom, "https://x.org/feed")[0]?.url === "https://x.org/call/1");
check("a web page is not a feed", parseFeed("<html><body>hi</body></html>", "https://x.org/").length === 0);
check("search words keep matching items", filterByWords(parseFeed(rss, "https://x.org/"), "film").length === 1);

const soon = new Date(Date.now() + 10 * 86_400_000);
const stamp = (hour: number) =>
  `${soon.getUTCFullYear()}${String(soon.getUTCMonth() + 1).padStart(2, "0")}${String(soon.getUTCDate()).padStart(2, "0")}T${hour}0000Z`;
const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:1
SUMMARY:Art gallery opening
DTSTART:${stamp(18)}
DTEND:${stamp(20)}
URL:https://events.example.org/opening
END:VEVENT
END:VCALENDAR`;
const jobsRss = `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Film editor</title><link>https://example.org/job/1</link><description>Edit films in Chicago</description></item></channel></rss>`;

let robotsBlocks = false; // flips the jobs host

const fakeFetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  const text = (body: string, type = "text/plain") =>
    new Response(body, { status: 200, headers: { "content-type": type } });
  if (url.includes("blocked.example.org") && url.endsWith("/robots.txt")) return text("User-agent: *\nDisallow: /");
  if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
  if (url.includes("blocked.example.org")) return text(rss, "application/rss+xml");
  if (url.includes("grants.example.org")) return text(rss, "application/rss+xml");
  if (url.includes("events.example.org")) return text(ics, "text/calendar");
  if (url.includes("example.org/jobs.rss")) return text(jobsRss, "application/rss+xml");
  return new Response("gone", { status: 500, statusText: "Server Error" });
}) as typeof fetch;
globalThis.fetch = fakeFetch;

const db = getDb();
const src = (id: string) => db.select().from(sources).where(eq(sources.id, id)).get()!;

const funding = await runSource(src("place:chicago-us:f1"), { force: true, quiet: true });
check("funding feed read", funding.status === "ok" && funding.found === 1 && funding.created === 1, JSON.stringify(funding));
check("stored as an opportunity", db.select().from(opportunities).all().some((o) => o.sourceId === "place:chicago-us:f1" && o.title.startsWith("Film grant")));

const job = await runJobBoard(src("place:chicago-us:l1"), { force: true });
check("job feed read in a country with no built-in board", job.status === "ok" && job.found === 1, JSON.stringify(job));
check("job carries the place's country and city", db.select().from(jobs).all().some((j) => j.country === "US" && j.city === "Chicago"));

const ev = await runEventSource(src("place:chicago-us:e1"), { force: true, fetchImpl: fakeFetch });
check("iCal events read", ev.status === "ok" && ev.found === 1, JSON.stringify(ev));
check("event belongs to the place's city", db.select().from(events).all().some((e) => e.city === "chicago-us"));

/* ---- failure and robots ---- */
robotsBlocks = true;
store.upsertPlace({
  ...store.loadPlaces()[0],
  links: [
    ...store.loadPlaces()[0].links,
    { id: "b1", kind: "funding", label: "Blocked by robots", url: "https://blocked.example.org/", feedUrl: "https://blocked.example.org/feed.xml" },
  ],
});
const blocked = await runSource(src("place:chicago-us:b1"), { force: true, quiet: true });
check("robots.txt refusal is an error", blocked.status === "error" && /robots/i.test(blocked.error ?? ""), blocked.error);
check("source is flagged failing", src("place:chicago-us:b1").lastStatus === "error");

robotsBlocks = false;
const ok = await runJobBoard(src("place:chicago-us:l1"), { force: true });
check("recovers when the feed returns", ok.status === "ok" && src("place:chicago-us:l1").lastStatus === "ok");
globalThis.fetch = (async (input: RequestInfo | URL) =>
  String(input).endsWith("/robots.txt") ? new Response("", { status: 404 }) : new Response("<html>moved</html>", { status: 200 })) as typeof fetch;
const broke = await runJobBoard(src("place:chicago-us:l1"), { force: true });
check("a web page where a feed was is an error", broke.status === "error" && /isn't an RSS/.test(broke.error ?? ""), broke.error);
check("person is told once it breaks", db.select().from(notifications).all().filter((n) => n.entityId === "place:chicago-us:l1").length === 1);

/* ---- removal ---- */
store.removePlace("chicago-us");
check("removing a place removes its sources and finds", db.select().from(sources).all().every((s) => !s.id.startsWith("place:chicago-us")) && db.select().from(events).all().length === 0);
check("pack round trip", parsePack(JSON.stringify(buildPack(store.loadPlaces()))).ok);

/* ---- starter packs that ship with the app ---- */
{
  const { listStarterPacks } = await import("../src/server/places/starter-packs");
  const { readdirSync } = await import("node:fs");
  const packs = listStarterPacks();
  const before = store.loadPlaces().length;
  const files = readdirSync("packs").filter((f) => f.endsWith(".json") && f !== "example-pack.json");
  check("every real pack file is offered in the app", packs.length === files.length, `${packs.length} of ${files.length}`);
  for (const pack of packs) {
    const raw = JSON.parse(readFileSync(`packs/${pack.id}.json`, "utf8"));
    const total = raw.places.reduce((n: number, p: { links: unknown[] }) => n + p.links.length, 0);
    const kept = pack.places.reduce((n, p) => n + p.links.length, 0);
    check(`${pack.id}: nothing dropped by the gate`, kept === total && pack.places.length === raw.places.length, `${kept}/${total}`);
    check(`${pack.id}: not marked example`, raw.example !== true);
    const first = store.mergePlaces(pack.places);
    const second = store.mergePlaces(pack.places);
    check(`${pack.id}: adds places, second import adds nothing`, first.addedPlaces > 0 && second.addedPlaces + second.addedLinks === 0);
  }
  for (const pack of packs) for (const place of pack.places) store.removePlace(place.id);
  check("starter packs can be removed again", store.loadPlaces().length === before);
}

closeDb();
console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
