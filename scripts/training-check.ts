/**
 * Offline checks for the Screen Skills Ireland reader and the hand-checked
 * training calls. The HTML below is trimmed from the live pages as they stood
 * on 17 Dec 2026. No network, no database.
 *
 *   npx tsx scripts/training-check.ts
 */
import assert from "node:assert/strict";

import { SEED_OPPORTUNITIES, SEED_SOURCES } from "../src/server/db/seed-data";
import { listCourses, parseSkillsBundle, MENTORING_URL } from "../src/server/scrapers/screen-skills";
import { getAdapter } from "../src/server/scrapers/registry";

const NOW = new Date("2026-12-17T12:00:00Z");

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

const LISTING = `
<main>
<article class="article__item article__item--listing"> <a href="https://www.screenireland.ie/level-up-in-the-creative-industries-2026" class="article__inner article__inner--relative"> <div class="article__body article__body--absolute"> <h3 class="h3 article__title article__title--white"> Level up in the Creative Industries 2026 </h3> <div class="article__information"> <p class="article__date article__date--white article__date--padding"> Starting <time datetime="2027%-01-28"> 28.01.2027 </time> </p> <p class="article__text article__text--white-devices"> Dublin </p> </div> <span class="text-link text-link--alt article__link article__link--white"> Learn More </span> </div> </a> </article>
<article class="article__item article__item--listing"> <a href="https://www.screenireland.ie/directing-for-high-end-episodic-drama-2026" class="article__inner article__inner--relative"> <div class="article__body"> <h3 class="h3 article__title"> Directing for High-end Episodic Drama 2026 </h3> <div class="article__information"> <p class="article__date"> Starting <time datetime="2026%-12-14"> 14.12.2026 </time> </p> <p class="article__text"> Dublin </p> </div> </div> </a> </article>
<article class="article__item article__item--listing"> <a href="https://www.screenireland.ie/getting-the-best-out-of-ai-tools" class="article__inner article__inner--relative"> <div class="article__body"> <h3 class="h3 article__title"> Getting the best out of AI Tools </h3> <div class="article__information"> <p class="article__date"> Starting <time datetime="2027%-01-19"> 19.01.2027 </time> </p> <p class="article__text"> Online </p> </div> </div> </a> </article>
<article class="article__item article__item--listing"> <a href="https://www.screenireland.ie/step-up-to-production-accountant-2027" class="article__inner article__inner--relative"> <div class="article__body"> <h3 class="h3 article__title"> Step Up to Production Accountant 2027 </h3> <div class="article__information"> <p class="article__date"> Starting <time datetime="2026%-12-21"> 21.12.2026 </time> </p> <p class="article__text"> Online </p> </div> </div> </a> </article>
<article class="article__item article__item--listing"> <a href="https://www.screenireland.ie/courses/certificate-in-continuing-professional-development-in-wellbeing-coordination-in-the-arts-creative-sectors" class="article__inner article__inner--column"> <div class="article__body article__body--full-width article__body--full-width-alt"> <h3 class="h3 article__title"> Certificate in Continuing Professional Development in Wellbeing Coordination in the Arts &amp; Creative Sectors </h3><div class="article__information"> <p class="article__text article__text--dark"> Online </p> </div> <span class="text-link text-link--alt article__link"> Learn More </span> </div> </a> </article>
<article class="article__item"> <div class="article__inner"> <div class="article__body"> <h3 class="h3 article__title"> Fís Éireann/Screen Ireland Announces 25 New Mentorship Pairings </h3> <p class="article__date"> Posted: 16th Dec 2026 </p> <a href="https://www.screenireland.ie/news/fis-eireann-screen-ireland-announces-25-new-mentorship-pairings-for-screen-mentoring-scheme-2026" class="text-link article__link"> Learn More </a> </div> </div> </article>
</main>`;

const AI_TOOLS_PAGE = `
<p class="p p--white p--bold">Online Self-led</p>
<h1 class="h1 h1--large banner-detail__title"> Getting the best out of AI Tools </h1>
<div class="aside-container__box"> <p class="h6 aside-container__minititle"> Key Details </p> <ul class="aside-container__list">
<li class="aside-container__item"> <div class="aside-container__right"> <p class="aside-container__label"> Date </p> <time datetime="Tuesday, January 19th 2027" class="aside-container__information"> Tuesday, January 19th 2027<br> </time> </div> </li>
<li class="aside-container__item"> <div class="aside-container__right"> <p class="aside-container__label"> Venue </p> <span class="aside-container__information"> Online </span> </div> </li>
<li class="aside-container__item"> <div class="aside-container__right"> <p class="aside-container__label"> Cost </p> <span class="aside-container__information"> €75 </span> </div> </li>
<li class="aside-container__item"> <div class="aside-container__right"> <p class="aside-container__label">Tutor</p> <a href="https://www.screenireland.ie/skills/tutors/mark-egan" class="aside-container__link">Mark Egan</a> </div> </li>
</ul> </div>
<p>Participant Profile: This online course is aimed towards Filmmakers, media professionals and creatives who wish to get more from large language models.</p>
<p><strong>Deadline for applications: Friday, 8th January 2027.</strong></p>
<p>Course Dates: Tuesday, 19th January 2027</p>`;

const LEVEL_UP_PAGE = `
<p class="p p--white p--bold">Creatives</p>
<h1 class="h1 banner-detail__title"> Level up in the Creative Industries 2026 </h1>
<div class="aside-container__box"><ul class="aside-container__list">
<li class="aside-container__item"><p class="aside-container__label"> Venue </p> <span class="aside-container__information"> Dublin </span></li>
<li class="aside-container__item"><p class="aside-container__label"> Cost </p> <span class="aside-container__information"> €135 </span></li>
</ul></div>
<p>Participant profile People working in the Creative Industries wishing to step up to a supervisor/manager role.</p>`;

const MENTORING_PAGE = `<h1>Screen Mentoring Scheme</h1>
<p>The application deadline for this year's Screen Mentoring Scheme is Tuesday, 29th September 2026, 1pm.</p>`;

const BUNDLE = [
  `<section data-ts-page="listing">${LISTING}</section>`,
  `<section data-ts-page="detail" data-url="https://www.screenireland.ie/getting-the-best-out-of-ai-tools">${AI_TOOLS_PAGE}</section>`,
  `<section data-ts-page="detail" data-url="https://www.screenireland.ie/level-up-in-the-creative-industries-2026">${LEVEL_UP_PAGE}</section>`,
  `<section data-ts-page="mentoring">${MENTORING_PAGE}</section>`,
].join("\n");

/* Listing ---------------------------------------------------------- */

check("listing: reads course cards, skips news posts", () => {
  const cards = listCourses(LISTING, NOW);
  assert.equal(cards.length, 5);
  assert.ok(cards.every((card) => !card.url.includes("/news/")));
});

check("listing: upcoming means starting today or later; undated is not upcoming", () => {
  const upcoming = listCourses(LISTING, NOW)
    .filter((card) => card.upcoming)
    .map((card) => card.title);
  assert.deepEqual(upcoming, [
    "Level up in the Creative Industries 2026",
    "Getting the best out of AI Tools",
    "Step Up to Production Accountant 2027",
  ]);
});

check("listing: start date is Dublin midnight and venue is read", () => {
  const level = listCourses(LISTING, NOW).find((card) => card.title.startsWith("Level up"))!;
  assert.equal(level.startsAt?.toISOString(), "2027-01-28T00:00:00.000Z");
  assert.equal(level.venue, "Dublin");
});

/* Bundle ----------------------------------------------------------- */

const items = parseSkillsBundle(BUNDLE, NOW);
const byTitle = (title: string) => items.find((item) => item.title.startsWith(title))!;

check("bundle: upcoming courses plus the mentoring scheme", () => {
  assert.equal(items.length, 4);
  assert.ok(items.every((item) => item.kind === "training"));
});

check("course with a published deadline uses it", () => {
  const ai = byTitle("Getting the best out of AI Tools");
  assert.equal(ai.status, "open");
  assert.equal(ai.closesAt?.toISOString(), "2027-01-08T17:00:00.000Z");
  assert.equal(ai.deadlineNote, "Friday, 8th January 2027");
  assert.equal(ai.confidence, 0.85);
  assert.match(ai.summary ?? "", /Online Self-led/);
  assert.match(ai.summary ?? "", /cost €75/);
  assert.match(ai.eligibilityMd ?? "", /Filmmakers, media professionals/);
});

check("course without a deadline falls back to its start date, flagged", () => {
  const level = byTitle("Level up");
  assert.equal(level.closesAt?.toISOString(), "2027-01-28T09:00:00.000Z");
  assert.match(level.deadlineNote ?? "", /No deadline published; course starts 28 Jan 2027/);
  assert.ok(level.confidence < 0.9);
  assert.match(level.summary ?? "", /Creatives/);
  assert.match(level.summary ?? "", /cost €135/);
});

check("course with no page fetched still appears from its card", () => {
  const step = byTitle("Step Up to Production Accountant");
  assert.equal(step.closesAt?.toISOString(), "2026-12-21T09:00:00.000Z");
  assert.deepEqual(step.disciplines, ["film", "tv"]);
});

check("mentoring scheme: past deadline reads as closed", () => {
  const mentoring = items.find((item) => item.url === MENTORING_URL)!;
  assert.equal(mentoring.status, "closed");
  assert.equal(mentoring.closesAt?.toISOString(), "2026-09-29T12:00:00.000Z");
  assert.equal(mentoring.confidence, 1);
});

check("mentoring scheme: missing page leaves it undated, not dropped", () => {
  const bare = parseSkillsBundle(`<section data-ts-page="listing">${LISTING}</section>`, NOW);
  const mentoring = bare.find((item) => item.url === MENTORING_URL)!;
  assert.equal(mentoring.status, "unknown");
  assert.equal(mentoring.closesAt, null);
});

/* Wiring ----------------------------------------------------------- */

check("adapter is registered and the source points at it", () => {
  assert.ok(getAdapter("screen_skills"));
  const source = SEED_SOURCES.find((entry) => entry.id === "screen-skills-ireland")!;
  assert.equal(source.kind, "training");
  assert.equal(source.adapterKey, "screen_skills");
});

check("hand-checked opportunities point at seeded sources", () => {
  const ids = new Set(SEED_SOURCES.map((entry) => entry.id));
  for (const row of SEED_OPPORTUNITIES) {
    assert.ok(ids.has(row.sourceId), `${row.id} → ${row.sourceId}`);
  }
  for (const id of ["seed-iwc-national-mentoring-2027", "seed-poetry-ireland-introductions-2027", "seed-nta-shadowing-database"]) {
    assert.equal(SEED_OPPORTUNITIES.find((row) => row.id === id)?.kind, "training", id);
  }
});

check("Irish Writers Centre mentoring closes 29 Dec 2026, 4pm Dublin", () => {
  const nmp = SEED_OPPORTUNITIES.find((row) => row.id === "seed-iwc-national-mentoring-2027")!;
  assert.equal(nmp.closesAt?.toISOString(), "2026-12-29T16:00:00.000Z");
});

console.log(`✓ ${passed} training checks passed`);
