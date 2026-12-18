/**
 * Smoke test for the FilmFreeway sheet import and for importing picked files,
 * on made-up data in a throwaway database.
 *
 *   npx tsx scripts/filmfreeway-smoke.ts
 */
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-filmfreeway-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { projectSubmissions, projects } = await import("../src/server/db/schema");
const ff = await import("../src/server/imports/filmfreeway");
const { isSubmittableCsv } = await import("../src/server/imports/submittable");
const { FILMFREEWAY_SHEET_HEADER, ensureDataDirs, importsDir } = await import("../src/server/db/paths");
const { classifyImport, importFromDocuments, importTexts, listImportFiles } = await import(
  "../src/server/imports/manifests"
);
ensureDataDirs();

const first = `${FILMFREEWAY_SHEET_HEADER}"Salt Water, Again",Example International Film Festival,Best Short Drama,2025-02-01,In Consideration,Undecided,$40.00,,FF-1001,Short,12:30
Salt Water Again,Example International Film Festival,Best Irish Short,2025-02-01,In Consideration,Semi-Finalist,$40.00,2025-05-10,FF-1002,Short,12:30
The Long Field,Example Screenplay Competition,Feature Screenplay,"Mar 3, 2025",In Consideration,Not Selected,25,2025-06-01,FF-1003,Screenplay,
The Long Field,Example Docs Fest,Feature,03/10/2025,Withdrawn,Undecided,,,,Documentary,1:32:00
`;
const later = first.replace("In Consideration,Undecided,$40.00,,FF-1001", "In Consideration,Award Winner,$40.00,2025-07-01,FF-1001");

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

check("recognised as FilmFreeway", ff.isFilmFreewayTable(first));
check("not taken for Submittable", !isSubmittableCsv(first));
check("Submittable not taken for FilmFreeway", !ff.isFilmFreewayTable("Title,Organization,Status\nA,B,Received\n"));
check("tab-separated works", ff.isFilmFreewayTable(first.replace(/,/g, "\t").replace(/"/g, "")));
const parsed = ff.readFilmFreewayTable(first);
check("four rows", parsed.rows.length === 4, JSON.stringify(parsed.errors));
check("statuses", parsed.rows.map((r) => r.status).join() === "sent,accepted,rejected,withdrawn", parsed.rows.map((r) => r.status).join());
check("formats", parsed.rows.map((r) => r.format).join() === "short,short,screenplay,documentary", parsed.rows.map((r) => r.format).join());
check("kinds", parsed.rows.map((r) => r.kind).join() === "festival,festival,competition,festival", parsed.rows.map((r) => r.kind).join());
check("fee and dates", parsed.rows[0].feeCents === 4000 && parsed.rows[2].submittedAt === "2025-03-03" && parsed.rows[1].respondedAt === "2025-05-10");
check("runtime guess", ff.guessFormat("", "95 min") === "feature" && ff.guessFormat("", "14:00") === "short");
check("single Status column holding a result", ff.mapFilmFreewayStatus("Not Selected", "") === "rejected" && ff.mapFilmFreewayStatus("Finalist", "") === "accepted");

const db = getDb();
ff.importFilmFreewayTable(first, { dry: true });
check("dry run writes nothing", db.select().from(projects).all().length === 0);

const run1 = ff.importFilmFreewayTable(first);
const made = db.select().from(projects).all();
check("two films, comma title matched loosely", made.length === 2, made.map((p) => `${p.title}/${p.format}`).join("; "));
check("formats kept", made.some((p) => p.format === "short") && made.some((p) => p.format === "screenplay"));
let subs = db.select().from(projectSubmissions).all();
check("four submissions (two categories at one festival)", subs.length === 4, run1.errors.join("; "));
check("placing kept as response", subs.some((s) => s.response === "Semi-Finalist" && s.status === "accepted"));

const run2 = ff.importFilmFreewayTable(first);
check("re-import adds nothing", db.select().from(projectSubmissions).all().length === 4 && run2.skipped.length === 4, run2.created.join("; "));

ff.importFilmFreewayTable(later);
subs = db.select().from(projectSubmissions).all();
check(
  "newer sheet updates the right category",
  subs.length === 4 && subs.some((s) => s.notes?.includes("Best Short Drama") && s.response === "Award Winner") &&
    subs.some((s) => s.notes?.includes("Best Irish Short") && s.response === "Semi-Finalist"),
);

// Picked files: any name, any folder; unknown and Excel files are reported, not guessed.
check("xlsx is refused with advice", classifyImport("export.xlsx", "PK...").error?.includes("CSV") === true);
const picked = importTexts([
  { file: "anything.csv", text: later },
  { file: "notes.csv", text: "a,b\n1,2\n" },
  { file: "projects.json", text: JSON.stringify({ projects: [{ title: "A New Story", format: "short_stories" }] }) },
]);
check("picked files: three reports", picked.length === 3, picked.map((r) => r.kind).join());
check("picked JSON imported", db.select().from(projects).all().some((p) => p.title === "A New Story"));
check("unknown file named in errors", picked.some((r) => r.kind === "unknown" && r.errors[0].startsWith("notes.csv")));

// The Imports folder still works, and a blank sheet lists as FilmFreeway.
mkdirSync(importsDir(), { recursive: true });
writeFileSync(path.join(importsDir(), "FilmFreeway submissions.csv"), FILMFREEWAY_SHEET_HEADER);
writeFileSync(path.join(importsDir(), "mine.csv"), later);
const listed = listImportFiles();
check("blank sheet lists as FilmFreeway", listed.some((l) => l.kind === "filmfreeway" && l.count === 0), JSON.stringify(listed));
const fromDocs = importFromDocuments();
check("Imports folder import", fromDocs.length === 2 && fromDocs.every((r) => r.created.length === 0));

// Film details: a saved FilmFreeway project page fills blanks and the old placeholder, never the person's words.
const { createProject } = await import("../src/server/projects/service");
const pageFor = (title: string, blurb: string) => `<html><head><title>${title} - FilmFreeway</title>
<meta name="description" content="${blurb}"><meta property="og:title" content="${title}"><meta property="og:description" content="${blurb}"></head>
<body><section class="ProjectPage-section"><h2 class="ProjectPage-sectionLabel">Synopsis</h2>
<div class="ProjectPage-prose" data-project-clamp="synopsis">
<p>${blurb}</p><p>A second paragraph &amp; more.</p></div>
<p class="ProjectPage-meta"><span class="ProjectPage-metaValue">2025</span><span class="ProjectPage-metaSeparator">•</span>
<span class="ProjectPage-metaValue">7m 14s</span><span class="ProjectPage-metaSeparator">•</span>
<span class="ProjectPage-metaValue">Short, Comedy, Crime</span></p>
<h3 class="ProjectPage-subheading">Director Statement</h3>
<div class="ProjectPage-prose" data-project-clamp="statement"><p>Made in 48 hours.</p></div></section></body></html>`;
const parsedPage = (await import("../src/server/imports/filmfreeway-pages")).parseFilmFreewayPage(
  pageFor("The Lighthouse Dares", "Two scallywags dare each other. They go too far."),
);
check(
  "page parsed",
  parsedPage?.title === "The Lighthouse Dares" && parsedPage.year === "2025" && parsedPage.runtime === "7m 14s" &&
    parsedPage.genres.join() === "Short,Comedy,Crime" && parsedPage.logline === "Two scallywags dare each other." &&
    parsedPage.statement === "Made in 48 hours." && parsedPage.synopsis?.includes("& more") === true,
  JSON.stringify(parsedPage),
);
createProject({ title: "The Lighthouse Dares", format: "short", synopsisMd: "FilmFreeway filmography: Short. Year: 2025. Credit: Director, Writer." });
createProject({ title: "Hand Written", format: "short", synopsisMd: "My own words." });
const dares = pageFor("The Lighthouse Dares", "Two scallywags dare each other. They go too far.");
check("classified as a page", classifyImport("Known.html", dares).kind === "filmfreeway-page" && classifyImport("x.html", "<html></html>").kind === "unknown");
const pageRun = importTexts([
  { file: "Known.html", text: dares },
  { file: "Hand.html", text: pageFor("Hand Written", "Something else.") },
]);
const pj = db.select().from(projects).all();
const gp = pj.find((p) => p.title === "The Lighthouse Dares");
check("placeholder replaced by synopsis", gp?.synopsisMd?.startsWith("Two scallywags") === true && gp.synopsisMd.includes("2025 · 7m 14s · Short, Comedy, Crime") && gp.logline === "Two scallywags dare each other.", gp?.synopsisMd ?? "");
check("own words kept, logline filled", pj.find((p) => p.title === "Hand Written")?.synopsisMd === "My own words.");
const countBefore = pj.length;
const again = importTexts([{ file: "Known.html", text: dares }]);
check("page re-import: no duplicates, nothing to fill", db.select().from(projects).all().length === countBefore && again[0].created.length === 0, JSON.stringify(pageRun.map((r) => r.created)));

// A sheet with detail columns fills an existing project's placeholder on re-import, without new projects or submissions.
createProject({ title: "Sheet Film", format: "short", synopsisMd: "FilmFreeway filmography: Short. Year: 2024." });
const detailed = `Project,Festival,Status,Synopsis,Logline,Genre,Year,Runtime
Sheet Film,Some Festival,In Consideration,A long synopsis here.,A tight logline.,"Drama, Short",2024,12:30
`;
const subsBefore = db.select().from(projectSubmissions).all().length;
ff.importFilmFreewayTable(detailed);
ff.importFilmFreewayTable(detailed);
const sf = db.select().from(projects).all().filter((p) => p.title === "Sheet Film");
check("sheet columns fill details once", sf.length === 1 && sf[0].logline === "A tight logline." && sf[0].synopsisMd?.startsWith("A long synopsis here.") === true && sf[0].synopsisMd.includes("Drama, Short"), sf[0]?.synopsisMd ?? "");
check("one new submission only", db.select().from(projectSubmissions).all().length === subsBefore + 1);

// One-click fetch, against a pretend FilmFreeway.
const { fetchFilmFreewayDetails, profileSlug, parseProfileFilms } = await import("../src/server/imports/filmfreeway-pages");
check("profile address forms", profileSlug("https://www.filmfreeway.com/Some.Name?x=1") === "Some.Name" && profileSlug("Some_Name") === "Some_Name" && profileSlug("http://evil.example/../x") === "evil.example");
createProject({ title: "Fetched Film", format: "short", synopsisMd: "FilmFreeway filmography: Short." });
createProject({ title: "Private One", format: "short" });
const filmography = JSON.stringify({ projects: [{ title: "Fetched Film ", url: "/FetchedFilm" }, { title: "Unlisted", url: null }, { title: "Private One", url: "/PrivateOne" }] });
const profileHtml = `<div data-props="{&quot;filmography&quot;:${filmography.replace(/"/g, "&quot;")}}"></div>`;
check("profile films parsed", parseProfileFilms(profileHtml).length === 3 && parseProfileFilms(profileHtml)[1].path === null);
const asked: string[] = [];
const fake = async (url: string) => {
  asked.push(url);
  const body = url.endsWith("/Someone") ? profileHtml : url.endsWith("/FetchedFilm") ? pageFor("Fetched Film", "A fetched blurb.") : "<html><title>Private Project</title></html>";
  return { ok: true, status: 200, text: async () => body };
};
const fetched = await fetchFilmFreewayDetails("filmfreeway.com/Someone", { fetcher: fake, pauseMs: 0 });
const ffilm = db.select().from(projects).all().find((p) => p.title === "Fetched Film");
check("fetch fills film, only filmfreeway.com asked", ffilm?.synopsisMd?.startsWith("A fetched blurb.") === true && ffilm.logline === "A fetched blurb." && asked.every((u) => u.startsWith("https://filmfreeway.com/")), JSON.stringify(fetched));
check("unlisted skipped, private reported", fetched.skipped.some((l) => l.startsWith("Unlisted")) && fetched.errors.some((l) => l.startsWith("Private One")));
const fetchedAgain = await fetchFilmFreewayDetails("Someone", { fetcher: fake, pauseMs: 0 });
check("fetch again changes nothing", fetchedAgain.created.length === 0);

// Only one film, from inside its project.
createProject({ title: "Solo Film", format: "short" });
const soloList = JSON.stringify({ projects: [{ title: "Solo Film", url: "/SoloFilm" }, { title: "Fetched Film", url: "/FetchedFilm" }] });
const soloHtml = `<div data-props="{&quot;filmography&quot;:${soloList.replace(/"/g, "&quot;")}}"></div>`;
const soloAsked: string[] = [];
const soloFake = async (url: string) => {
  soloAsked.push(url);
  const body = url.endsWith("/Someone") ? soloHtml : pageFor("Solo Film", "Just this one.");
  return { ok: true, status: 200, text: async () => body };
};
const solo = await fetchFilmFreewayDetails("Someone", { fetcher: soloFake, pauseMs: 0, onlyTitle: "Solo Film" });
check("single-film fetch reads only that film's page", solo.created.length === 1 && soloAsked.length === 2 && !soloAsked.some((u) => u.endsWith("/FetchedFilm")), JSON.stringify(solo));
const missing = await fetchFilmFreewayDetails("Someone", { fetcher: soloFake, pauseMs: 0, onlyTitle: "Not On Profile" });
check("single-film fetch says when the film isn't listed", missing.errors.length === 1);

closeDb();
console.log(failures ? `${failures} failed` : "all passed");
process.exit(failures ? 1 : 0);
