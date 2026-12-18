/**
 * Offline checks for the Events parsers: dates, iCal, JSON-LD, listing cards,
 * the Dublin Event Guide, Ticketsolve and robots.txt. No network, no database.
 *
 *   npx tsx scripts/events-check.ts
 */
import assert from "node:assert/strict";

import { berlinDeAdapter } from "../src/server/events/adapters/berlin-de";
import { dublinCityAdapter } from "../src/server/events/adapters/dublin-city";
import { dublinEventGuideAdapter } from "../src/server/events/adapters/dublin-event-guide";
import { dublinIeAdapter } from "../src/server/events/adapters/dublin-ie";
import { artAtBerlinAdapter } from "../src/server/events/adapters/artatberlin";
import { cardsAdapter } from "../src/server/events/adapters/cards";
import { indexBerlinAdapter } from "../src/server/events/adapters/index-berlin";
import { ticketsolveAdapter } from "../src/server/events/adapters/ticketsolve";
import { parsePrice, scoreEvent, type EventPrefs } from "../src/server/events/score";
import { classifyEvent, fingerprintEvent, looksFree } from "../src/server/events/classify";
import { parseEventDate } from "../src/server/events/dates";
import { extractJsonLdEvents, parseIcal } from "../src/server/events/extract";
import type { EventParseContext } from "../src/server/events/types";
import { parseRobots, rulesAllow } from "../src/server/scrapers/robots";

const NOW = new Date("2026-12-13T12:00:00Z");
const DUB = "Europe/Dublin";
const BER = "Europe/Berlin";

let passed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
}

const iso = (date: Date | null | undefined) => date?.toISOString() ?? null;

function ctx(url: string, city: "dublin" | "berlin" = "dublin"): EventParseContext {
  return { url, city, timeZone: city === "berlin" ? BER : DUB, config: {}, now: NOW };
}

/* Dates ------------------------------------------------------------ */

check("weekday, ordinal, year and am/pm", () => {
  const parsed = parseEventDate("Sunday 14th December 2026, 11:00am", DUB, NOW)!;
  assert.equal(iso(parsed.start), "2026-12-14T11:00:00.000Z");
  assert.equal(parsed.allDay, false);
  assert.equal(parsed.inferredYear, false);
});

check("ordinal range sharing a month", () => {
  const parsed = parseEventDate("1st - 23rd December 2026", DUB, NOW)!;
  assert.equal(iso(parsed.start), "2026-12-01T00:00:00.000Z");
  assert.equal(iso(parsed.end), "2026-12-23T23:59:00.000Z");
  assert.equal(parsed.allDay, true);
});

check("range with no year infers this year", () => {
  const parsed = parseEventDate("Fri 20th Nov - Thu 31st Dec", DUB, NOW)!;
  assert.equal(iso(parsed.start), "2026-11-20T00:00:00.000Z");
  assert.equal(iso(parsed.end), "2026-12-31T23:59:00.000Z");
  assert.equal(parsed.inferredYear, true);
});

check("US-style English range on berlin.de", () => {
  const parsed = parseEventDate("December 17 - 20, 2026", BER, NOW)!;
  assert.equal(iso(parsed.start), "2026-12-16T23:00:00.000Z"); // midnight in Berlin
  assert.equal(iso(parsed.end), "2026-12-20T22:59:00.000Z");
});

check("range across a year end", () => {
  const parsed = parseEventDate("November 18, 2026 - January 10, 2027", BER, NOW)!;
  assert.equal(iso(parsed.start), "2026-11-17T23:00:00.000Z");
  assert.equal(iso(parsed.end), "2027-01-10T22:59:00.000Z");
});

check("numeric German date with Uhr", () => {
  const parsed = parseEventDate("Sat 12/12/2026 20:00 Uhr", BER, NOW)!;
  assert.equal(iso(parsed.start), "2026-12-12T19:00:00.000Z");
});

check("January with no year after December rolls forward", () => {
  const parsed = parseEventDate("Fri 8th Jan", DUB, NOW)!;
  assert.equal(iso(parsed.start), "2027-01-08T00:00:00.000Z");
});

check("German month names", () => {
  const parsed = parseEventDate("31. Oktober bis 27. Dezember 2026", BER, NOW)!;
  assert.equal(iso(parsed.start), "2026-10-30T23:00:00.000Z");
  assert.equal(iso(parsed.end), "2026-12-27T22:59:00.000Z");
});

check("no date at all", () => {
  assert.equal(parseEventDate("Date not yet known", BER, NOW), null);
});

check("summer time in Dublin", () => {
  const parsed = parseEventDate("16 June 2027 7.30pm", DUB, NOW)!;
  assert.equal(iso(parsed.start), "2027-06-16T18:30:00.000Z");
});

/* Classification ---------------------------------------------------- */

check("kinds", () => {
  assert.equal(classifyEvent({ title: "Punkfilmfest", categoryText: "Film festival" }), "film");
  assert.equal(classifyEvent({ title: "Poetry Night at the Library" }), "words");
  assert.equal(classifyEvent({ title: "Christmas Market at KaDeWe" }), "festive");
  assert.equal(classifyEvent({ title: "Department meeting" }), "other");
  assert.equal(looksFree("Free admission"), true);
  assert.equal(looksFree("Free WiFi on site"), false);
  assert.equal(
    fingerprintEvent("Bill Bailey!", "dublin", new Date("2026-12-13T20:00:00Z")),
    "dublin|2026-12-13|bill bailey",
  );
});

/* iCal ------------------------------------------------------------- */

check("iCal from The Events Calendar", () => {
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Dublin Castle - ECPv6.16.3//NONSGML v1.0//EN",
    "BEGIN:VEVENT",
    "DTSTART;TZID=Europe/Dublin:20261219T190000",
    "DTEND;TZID=Europe/Dublin:20261219T210000",
    "UID:10000123-1766170800-1766178000@dublincastle.ie",
    "SUMMARY:Carols in the Chapel Royal\\, by candlelight",
    "DESCRIPTION:A concert of carols.\\nBooking essential.",
    "URL:https://dublincastle.ie/event/carols/",
    "LOCATION:Chapel Royal\\, Dublin Castle\\, Dame St",
    "CATEGORIES:Music",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "DTSTART;VALUE=DATE:20251029",
    "DTEND;VALUE=DATE:20260427",
    "SUMMARY:EXHIBITION: IRREVERENT IRELAND",
    "URL:https://dublincastle.ie/event/irreverent-ireland/",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const rows = parseIcal(ics, ctx("https://dublincastle.ie/events-calendar/?ical=1"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "Carols in the Chapel Royal, by candlelight");
  assert.equal(iso(rows[0].startsAt), "2026-12-19T19:00:00.000Z");
  assert.equal(rows[0].venue, "Chapel Royal");
  assert.equal(rows[0].categoryText, "Music");
  assert.equal(rows[1].allDay, true);
  assert.equal(iso(rows[1].endsAt), "2026-04-26T22:59:00.000Z");
});

/* JSON-LD ------------------------------------------------------------ */

check("schema.org events in an ItemList", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        item: {
          "@type": "MusicEvent",
          name: "Late Night Jazz",
          url: "/e/late-night-jazz",
          startDate: "2026-12-18T21:00:00+01:00",
          location: { "@type": "Place", name: "A-Trane" },
          offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
        },
      },
    ],
  })}</script></head><body></body></html>`;
  const rows = extractJsonLdEvents(html, ctx("https://example.de/events", "berlin"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url, "https://example.de/e/late-night-jazz");
  assert.equal(iso(rows[0].startsAt), "2026-12-18T20:00:00.000Z");
  assert.equal(rows[0].venue, "A-Trane");
  assert.equal(rows[0].free, true);
});

/* Listing cards ------------------------------------------------------ */

check("Dublin City Council cards", () => {
  const html = `<main><div class="view-content">
    <div class="card"><img src="/sites/default/files/styles/card/public/a.jpg">
      <h3><a href="/events/christmas-dublin-1957">Christmas in Dublin 1957</a></h3>
      <div class="date">Monday 14th December 2026, 12:00pm</div>
      <div class="venue">Dolphin's Barn Library</div></div>
    <div class="card"><h3><a href="/events/twinkle-trail">Twinkle Trail</a></h3>
      <div class="date">1st - 23rd December 2026</div></div>
    <nav class="pager"><a href="/events?page=1">Next</a></nav>
  </div></main>`;
  const rows = dublinCityAdapter.parse(html, ctx("https://www.dublincity.ie/events?page=0"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "Christmas in Dublin 1957");
  assert.equal(rows[0].venue, "Dolphin's Barn Library");
  assert.equal(iso(rows[0].startsAt), "2026-12-14T12:00:00.000Z");
  assert.ok(rows[0].imageUrl?.startsWith("https://www.dublincity.ie/sites/"));
  assert.equal(iso(rows[1].endsAt), "2026-12-23T23:59:00.000Z");
});

check("Drupal <time datetime> wins over text", () => {
  const html = `<div><article><h2><a href="/events/talk">A talk</a></h2>
    <time datetime="2026-12-15T18:30:00Z">15 Dec</time></article>
    <article><h2><a href="/events/other">Other</a></h2></article></div>`;
  const rows = dublinCityAdapter.parse(html, ctx("https://www.dublincity.ie/events"));
  assert.equal(iso(rows[0].startsAt), "2026-12-15T18:30:00.000Z");
});

check("Dublin.ie What's On cards", () => {
  const html = `<section>
    <div class="listing"><a href="/whats-on/listings/twinkletown/"><img src="x.jpg"></a>
      <h3><a href="/whats-on/listings/twinkletown/">TwinkleTown</a></h3>
      <p>Smithfield Square / St Patrick's Park</p><p>Fri 20th Nov - Thu 31st Dec</p></div>
    <div class="listing"><h3><a href="/whats-on/listings/bill-bailey/">Bill Bailey</a></h3>
      <p>3Arena</p><p>Sun 13th Dec</p><a href="/whats-on/listings/bill-bailey/">Read More</a></div>
  </section>`;
  const rows = dublinIeAdapter.parse(html, ctx("https://dublin.ie/whats-on/"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].venue, "Smithfield Square / St Patrick's Park");
  assert.equal(iso(rows[1].startsAt), "2026-12-13T00:00:00.000Z");
  assert.equal(rows[1].venue, "3Arena");
});

check("berlin.de teasers", () => {
  const html = `<div class="teaser-list">
    <div class="teaser"><h3><a href="https://www.berlin.de/en/events/2819212-2842498-louis-lewandowski-festival.en.html">Louis Lewandowski Festival</a></h3>
      <p class="date">December 17 - 20, 2026</p><p>Synagogal choral music from around the world at the Rykestrasse synagogue and elsewhere.</p>
      <a href="https://www.berlin.de/en/events/2819212-2842498-louis-lewandowski-festival.en.html">more</a></div>
    <div class="teaser"><h3><a href="/en/trade-fairs/1-7918797-made-in-berlin-job-fair.en.html">Made in Berlin Job Fair</a></h3>
      <p>Date not yet known</p></div>
    <div class="teaser"><h3><a href="/en/tickets/exhibitions/kreuzberg-8ff144d6-975c-473b-82ab-1f309daab9be/">Kreuzberg</a></h3>
      <p>Gropius Bau</p></div>
    <a href="/en/events/january/">Events in January</a>
  </div>`;
  const rows = berlinDeAdapter.parse(html, ctx("https://www.berlin.de/en/events/december/", "berlin"));
  assert.equal(rows.length, 3);
  assert.equal(iso(rows[0].startsAt), "2026-12-16T23:00:00.000Z");
  assert.ok(rows[0].summary?.includes("Synagogal"));
  assert.equal(rows[1].startsAt, null);
  assert.equal(rows[1].venue, undefined);
  assert.equal(rows[2].venue, "Gropius Bau");
});

check("berlin.de pages follow the Berlin calendar", () => {
  const pages = berlinDeAdapter.pages!("https://www.berlin.de/en/events/", { months: "2" }, NOW);
  assert.deepEqual(pages, [
    "https://www.berlin.de/en/weekend-tips/",
    "https://www.berlin.de/en/events/december/",
    "https://www.berlin.de/en/events/january/",
  ]);
});

/* Dublin Event Guide ------------------------------------------------- */

check("Dublin Event Guide day lists", () => {
  const html = `<article>
    <h2>Monday 14 December</h2>
    <ul>
      <li><a href="https://www.dublincity.ie/events/crib">Live Animal Crib</a> (10-24 Dec) 11:00-16:00 The Mansion House, Dawson Street, Dublin 2</li>
      <li><a href="https://www.eventbrite.ie/e/poetry-123">Poetry Open Mic</a> 19:30 The Library Project (Booking required)</li>
    </ul>
    <h2>Tuesday 15 December</h2>
    <ul><li><a href="https://www.dublincity.ie/events/crib">Live Animal Crib</a> (10-24 Dec) 11:00-16:00 The Mansion House</li></ul>
    <h2>About us</h2><ul><li><a href="https://example.com">Not an event</a></li></ul>
  </article>`;
  const rows = dublinEventGuideAdapter.parse(html, ctx("https://www.dublineventguide.com/"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "Live Animal Crib");
  assert.equal(iso(rows[0].startsAt), "2026-12-14T11:00:00.000Z");
  assert.equal(iso(rows[0].endsAt), "2026-12-15T23:59:00.000Z");
  assert.equal(rows[0].venue, "The Mansion House, Dawson Street, Dublin 2");
  assert.equal(rows[1].venue, "The Library Project");
  assert.equal(rows[1].summary, "Booking required.");
  assert.equal(rows[1].free, true);
});

/* Ticketsolve -------------------------------------------------------- */

check("Ticketsolve shows.xml", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <venues><venue id="1"><name>Culture Club</name><shows>
    <show id="873612349"><name>Hidden Dublin: Dublin City Library and Archive</name>
      <description><![CDATA[<p>A guided visit.</p>]]></description>
      <event_category>Tour</event_category>
      <url>https://cultureclubdublin.ticketsolve.com/shows/873612349</url>
      <images><image priority="99"><url size="medium">https://img.example/m.jpg</url></image></images>
      <events>
        <event id="2"><date_time format="ISO 8601" zone="IST">2027-01-14T11:00:00+00:00</date_time>
          <prices><price><type>full</type><face_price currency="EUR">0.0</face_price></price></prices></event>
        <event id="1"><date_time format="ISO 8601" zone="IST">2027-01-07T11:00:00+00:00</date_time></event>
      </events></show>
    <show id="5"><name>Past show</name><url>https://x/5</url><events></events></show>
  </shows></venue></venues>`;
  const rows = ticketsolveAdapter.parse(xml, ctx("https://cultureclubdublin.ticketsolve.com/shows.xml"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].venue, "Culture Club");
  assert.equal(iso(rows[0].startsAt), "2027-01-07T11:00:00.000Z");
  assert.equal(iso(rows[0].endsAt), "2027-01-14T11:00:00.000Z");
  assert.equal(rows[0].free, true);
  assert.equal(rows[0].summary, "A guided visit.");
});

/* Fine art and underground ------------------------------------------ */

check("INDEX Berlin events list", () => {
  const html = `<main>
    <div class="day"><strong>Sunday, December 13</strong></div>
    <div class="event">
      <a href="/events/list/46936/time-to-kill">Anna Example, Ben Example</a>
      <a href="/events/list/46936/time-to-kill">TIME TO KILL</a>
      <div>LOOCK Galerie</div><div>Opening  4–8pm</div>
      <a href="/my_tour/add/46936">Tour</a> <a href="/events/list/46936/time-to-kill.ics">Cal</a>
    </div>
    <div class="event">
      <a href="/events/list/47003/small-talk">Small talk with Bettina Allamoda</a>
      <div>Laura Mars Gallery</div><div>Talk  7pm</div>
    </div>
    <div class="day"><strong>Monday, December 14</strong></div>
    <div class="event"><a href="/events/list/46683/boden">BODEN</a><div>HAU Hebbel am Ufer</div><div>Performance</div></div>
  </main>`;
  const rows = indexBerlinAdapter.parse(html, ctx("https://www.indexberlin.com/events/list/", "berlin"));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].title, "Anna Example, Ben Example: TIME TO KILL");
  assert.equal(rows[0].venue, "LOOCK Galerie");
  assert.equal(rows[0].categoryText, "Opening");
  assert.equal(iso(rows[0].startsAt), "2026-12-13T15:00:00.000Z");
  assert.equal(iso(rows[0].endsAt), "2026-12-13T19:00:00.000Z");
  assert.equal(rows[0].free, true);
  assert.equal(iso(rows[1].startsAt), "2026-12-13T18:00:00.000Z");
  assert.equal(rows[2].allDay, true);
  assert.equal(iso(rows[2].startsAt), "2026-12-13T23:00:00.000Z");
});

check("ART@Berlin feed", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title>Fritz André Kracht | Discovery. Polaroids | Semjon Contemporary | 15.12.2026–17.01.2027</title>
      <link>https://www.artatberlin.com/en/exhibition-fritz/</link><description><![CDATA[<p>Polaroids.</p>]]></description></item>
    <item><title>An essay about painting</title><link>https://www.artatberlin.com/en/essay/</link></item>
  </channel></rss>`;
  const rows = artAtBerlinAdapter.parse(xml, ctx("https://www.artatberlin.com/en/feed/", "berlin"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "Fritz André Kracht: Discovery. Polaroids");
  assert.equal(rows[0].venue, "Semjon Contemporary");
  assert.equal(iso(rows[0].startsAt), "2026-12-14T23:00:00.000Z");
  assert.equal(iso(rows[0].endsAt), "2027-01-17T22:59:00.000Z");
});

check("cards adapter driven by config (Project Arts Centre)", () => {
  const html = `<div class="grid">
    <div class="card"><a href="https://projectartscentre.ie/events/plantation/"></a><h3>Plantation</h3>
      <p>Rehana Zaman</p><p>23 Oct – 19 Dec 2026</p><span>Exhibitions/Visual Art</span></div>
    <div class="card"><a href="https://projectartscentre.ie/events/dyke-the-halls/"></a><h3>DYKE THE HALLS</h3>
      <p>King x Project Arts Centre</p><p>18 December</p><span>Special Event</span></div>
  </div>`;
  const context = ctx("https://projectartscentre.ie/events/");
  context.config = {
    linkPattern: "^/events/[^/]+/?$",
    categoryPattern: "^(exhibitions?(/visual art)?|visual art|theatre|music|special event)$",
  };
  const rows = cardsAdapter.parse(html, context);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "Plantation");
  assert.equal(rows[0].categoryText, "Exhibitions/Visual Art");
  assert.equal(iso(rows[1].startsAt), "2026-12-18T00:00:00.000Z");
});

check("prices", () => {
  assert.equal(parsePrice("Tickets from €8, €12 on the door"), 8);
  assert.equal(parsePrice("12,50 EUR"), 12.5);
  assert.equal(parsePrice("Eintritt frei"), 0);
  assert.equal(parsePrice("Doors 8pm"), null);
});

check("scores favour fine art, underground and cheap", () => {
  const prefs: EventPrefs = {
    hiddenKinds: new Set(["family", "festive"]),
    minScore: 40,
    maxPrice: 15,
    symbol: "€",
    extraTerms: [],
    muteTerms: ["bingo"],
  };
  const opening = scoreEvent(
    { title: "TIME TO KILL", kind: "art", categoryText: "Opening", venue: "LOOCK Galerie", free: true, sourceFocus: "art" },
    prefs,
  );
  const noise = scoreEvent({ title: "Experimental noise night", kind: "music", priceText: "€8" }, prefs);
  const arena = scoreEvent({ title: "Queen tribute", kind: "music", venue: "3Arena", priceText: "€59" }, prefs);
  const santa = scoreEvent({ title: "Storytime with Santa", kind: "family" }, prefs);
  const bingo = scoreEvent({ title: "Drag bingo", kind: "other" }, prefs);
  assert.ok(opening.score >= 90, `opening ${opening.score}`);
  assert.ok(noise.score >= 50, `noise ${noise.score}`);
  assert.ok(arena.score < 40, `arena ${arena.score}`);
  assert.ok(santa.score < 40, `santa ${santa.score}`);
  assert.equal(bingo.score, 0);
  assert.equal(noise.priceMin, 8);
});

/* robots.txt --------------------------------------------------------- */

check("robots.txt rules", () => {
  const rules = parseRobots(
    [
      "User-agent: Googlebot",
      "Disallow: /",
      "",
      "User-agent: *",
      "Disallow: /search/",
      "Disallow: *?calendar*",
      "Allow: /events/rss/allowed$",
      "Disallow: /events/rss/",
    ].join("\n"),
  );
  assert.equal(rulesAllow(rules, "/events?page=1"), true);
  assert.equal(rulesAllow(rules, "/search/x"), false);
  assert.equal(rulesAllow(rules, "/d/x?calendar=1"), false);
  assert.equal(rulesAllow(rules, "/events/rss/allowed"), true);
  assert.equal(rulesAllow(rules, "/events/rss/other"), false);
  assert.equal(rulesAllow(parseRobots("User-agent: *\nDisallow:"), "/anything"), true);
});

console.log(`events-check: ${passed} checks passed`);
