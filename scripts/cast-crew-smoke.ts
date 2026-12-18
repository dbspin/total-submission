/**
 * Smoke test for cast & crew: merging, FilmFreeway page credits, IMDb saved page / pasted text,
 * and the Final delivery stage, on made-up data in a throwaway database.
 *
 *   npx tsx scripts/cast-crew-smoke.ts
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-castcrew-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");

const { closeDb } = await import("../src/server/db");
const { createProject, getProject } = await import("../src/server/projects/service");
const { addCredits, mergeCredits, setCredits } = await import("../src/server/projects/cast-crew");
const { parseImdbCredits, parseFilmFreewayCredits } = await import("../src/server/imports/credits");
const { importFilmFreewayPage } = await import("../src/server/imports/filmfreeway-pages");
const { PROJECT_STAGES } = await import("../src/server/projects/constants");
const { ensureDataDirs } = await import("../src/server/db/paths");
ensureDataDirs();

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

check("final_delivery sits between post and submitted", PROJECT_STAGES.indexOf("final_delivery") === PROJECT_STAGES.indexOf("post") + 1);
const id = createProject({ title: "Salt Water", format: "short", stage: "final_delivery" });
check("stage saved", getProject(id)?.stage === "final_delivery");

setCredits(id, [{ role: "Director", name: "Ada  Byrne" }, { role: "", name: "" }]);
check("empty rows dropped, spaces tidied", JSON.stringify(getProject(id)?.castCrew) === '[{"role":"Director","name":"Ada Byrne"}]');
check("merge keeps existing, skips duplicates", mergeCredits([{ role: "Director", name: "Ada Byrne" }], [{ role: "director", name: "ADA BYRNE" }, { role: "Editor", name: "Cal" }]).added.length === 1);

const imdbHtml = `<html><body><h4 class="dataHeaderWithBorder">Directed by</h4><table class="simpleCreditsTable"><tr><td class="name"><a>Ada Byrne</a></td><td>...</td><td class="credit"></td></tr></table>
<h4 class="dataHeaderWithBorder">Film Editing by</h4><table class="simpleCreditsTable"><tr><td><a>Cal Doyle</a></td><td>...</td><td>editor</td></tr></table>
<table class="cast_list"><tr><td><a>Mary Nolan</a></td><td class="character">Nora</td></tr></table></body></html>`;
const fromHtml = parseImdbCredits(imdbHtml);
check("IMDb saved page", fromHtml.length === 3 && fromHtml.some((c) => c.name === "Mary Nolan" && c.role === "Nora"), JSON.stringify(fromHtml));
const fromText = parseImdbCredits("Directed by\nAda Byrne\nCast\nMary Nolan ... Nora\nProduced by\nSam Lee\nEditor: Cal Doyle");
check("IMDb pasted text", fromText.length === 4, JSON.stringify(fromText));

const added = addCredits(id, fromHtml);
check("import adds only missing", added.length === 2 && getProject(id)!.castCrew.length === 3);
check("re-import adds nothing", addCredits(id, fromHtml).length === 0);

const ffPage = `<html><head><meta property="og:title" content="Salt Water - FilmFreeway"><meta property="og:description" content="A crossing. Two sisters."></head><body class="ProjectPage-x">
<div class="ProjectPage-credit"><span class="ProjectPage-creditRole">Producer</span><span class="ProjectPage-creditName">Sam Lee</span></div></body></html>`;
check("FilmFreeway credits parse", parseFilmFreewayCredits(ffPage).length === 1);
const report = importFilmFreewayPage(ffPage);
check("FilmFreeway page fills credits", report.created.length === 1 && getProject(id)!.castCrew.some((c) => c.name === "Sam Lee"), JSON.stringify(report));
check("existing credit untouched", getProject(id)!.castCrew[0].name === "Ada Byrne");

closeDb();
if (failures) process.exit(1);
console.log("all ok");
