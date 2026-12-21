/**
 * Fills a throwaway database with many invented projects, for timing the Projects tab.
 *
 *   TOTAL_SUBMISSION_DATA_DIR=/some/empty/folder npx tsx scripts/perf-seed.ts 3000
 */
import { closeDb, getDb } from "../src/server/db";
import { applications, files, projectSubmissions, projects, researchNotes } from "../src/server/db/schema";

const count = Number(process.argv[2] ?? 1000);
const db = getDb();
const formats = ["feature", "short", "documentary", "novel", "poem", "play", "painting", "tv_drama", "radio", "short_stories"];
const stages = ["idea", "development", "financing", "production", "post", "published"];
const states = ["sent", "accepted", "rejected", "no_response", "withdrawn"];
const appStates = ["draft", "submitted", "under_review", "awarded", "declined"];
const rand = (n: number) => Math.floor(Math.random() * n);
const t0 = Date.now();

db.transaction((tx) => {
  for (let i = 0; i < count; i++) {
    const id = `perf-${i}`;
    tx.insert(projects).values({
      id,
      title: `Invented project ${i}`,
      format: formats[i % formats.length] as never,
      stage: stages[rand(stages.length)] as never,
      logline: "An invented one-line logline for a synthetic project used only to time the page. ".repeat(2),
      synopsisMd: "Lorem synopsis. ".repeat(200),
      budgetTarget: 10000 + rand(500000),
      updatedAt: new Date(Date.now() - rand(1e10)),
    }).run();
    for (let s = 0; s < rand(8); s++) {
      tx.insert(projectSubmissions).values({
        id: `perf-sub-${i}-${s}`, projectId: id, outlet: `Outlet ${rand(500)}`,
        status: states[rand(states.length)] as never, submittedAt: new Date(),
      }).run();
    }
    for (let f = 0; f < rand(5); f++) {
      tx.insert(files).values({ id: `perf-file-${i}-${f}`, ownerType: "project", ownerId: id, title: `Draft ${f}` }).run();
    }
    for (let a = 0; a < rand(4); a++) {
      tx.insert(applications).values({
        id: `perf-app-${i}-${a}`, projectId: id, opportunityId: "seed-cnam-sound-vision", title: `Application ${a}`, status: appStates[rand(appStates.length)] as never,
      }).run();
    }
    if (i % 3 === 0) tx.insert(researchNotes).values({ id: `perf-note-${i}`, title: "Note", projectId: id }).run();
  }
});
console.log(`inserted ${count} projects in ${Date.now() - t0} ms`);
closeDb();
