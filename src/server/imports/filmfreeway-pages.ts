import { getDb } from "../db";
import { projects } from "../db/schema";
import { addCredits, type Credit } from "../projects/cast-crew";
import { updateProject } from "../projects/service";
import { parseFilmFreewayCredits } from "./credits";
import type { ImportReport } from "./manifests";

/**
 * Fills in a film's details from its FilmFreeway project page.
 *
 * FilmFreeway's submissions export (the .csv/.xls from My Submissions) holds
 * only festival, status, dates and category: no synopsis, logline, genre or
 * runtime (checked against a real export, Dec 2026). Those live on each film's
 * project page, so this reads a saved copy of one (browser: File → Save Page As,
 * "Web Page, HTML only" is enough) and fills the matching project.
 *
 * Only blanks and the old placeholder ("FilmFreeway filmography: …") are
 * filled; text the person wrote is never replaced. Re-importing is safe.
 */

export type FilmFreewayPage = {
  title: string;
  logline: string | null;
  synopsis: string | null;
  statement: string | null;
  year: string | null;
  runtime: string | null;
  genres: string[];
  credits: Credit[];
};

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

const decode = (value: string) =>
  value
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z#0-9]+);/gi, (whole, name) => entities[name.toLowerCase()] ?? whole);

/** Paragraphs of an HTML fragment as plain text, separated by blank lines. */
function proseText(fragment: string): string {
  const paragraphs = [...fragment.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1]);
  const parts = paragraphs.length > 0 ? paragraphs : [fragment];
  return parts
    .map((part) => decode(part.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

const meta = (html: string, key: string) => {
  const tag = html.match(new RegExp(`<meta\\b[^>]*(?:property|name)=["']${key}["'][^>]*>`, "i"))?.[0];
  const content = tag?.match(/content=(["'])([\s\S]*?)\1/i)?.[2];
  return content ? decode(content).trim() : null;
};

const clamp = (html: string, name: string) => {
  const start = html.search(new RegExp(`data-project-clamp=["']${name}["']`, "i"));
  if (start < 0) return null;
  const open = html.indexOf(">", start);
  const end = html.indexOf("</div>", open);
  if (open < 0 || end < 0) return null;
  return proseText(html.slice(open + 1, end)) || null;
};

/** True when text looks like a saved FilmFreeway project page. */
export function isFilmFreewayPage(name: string, text: string): boolean {
  return /\.html?$/i.test(name) && /ProjectPage-|filmfreeway/i.test(text.slice(0, 200000)) && /og:title/i.test(text);
}

export function parseFilmFreewayPage(html: string): FilmFreewayPage | null {
  const title = (meta(html, "og:title") ?? html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "")
    .replace(/\s*-\s*FilmFreeway\s*$/i, "")
    .trim();
  if (!title) return null;
  const synopsis = clamp(html, "synopsis") ?? meta(html, "og:description") ?? meta(html, "description");
  const values = [...html.matchAll(/class=["']ProjectPage-metaValue["'][^>]*>([\s\S]*?)<\/span>/gi)].map((m) =>
    decode(m[1].replace(/<[^>]+>/g, "")).trim(),
  );
  const year = values.find((v) => /^(19|20)\d{2}$/.test(v)) ?? null;
  const runtime = values.find((v) => /^\d+\s*(h|m|s)\b/i.test(v) || /^\d+:\d{2}/.test(v)) ?? null;
  const genreText = values.find((v) => v !== year && v !== runtime && v.length > 0) ?? "";
  const genres = genreText.split(",").map((g) => g.trim()).filter(Boolean);
  const description = meta(html, "og:description");
  return {
    title,
    // FilmFreeway has one blurb; it is the synopsis, and its first sentence makes the logline.
    logline: description ? firstSentences(description) : synopsis ? firstSentences(synopsis) : null,
    synopsis,
    statement: clamp(html, "statement"),
    credits: parseFilmFreewayCredits(html),
    year,
    runtime,
    genres,
  };
}

const firstSentences = (text: string) => {
  const flat = text.replace(/\s+/g, " ").trim();
  const first = flat.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? flat;
  return (first.length > 280 ? `${first.slice(0, 277).trimEnd()}…` : first) || null;
};

/** The synopsis text stored on a project: the blurb, then the facts and statement the page gave. */
export function composeSynopsis(film: {
  synopsis: string | null;
  year: string | null;
  runtime: string | null;
  genres: string[];
  statement?: string | null;
}): string | null {
  const facts = [film.year, film.runtime, film.genres.join(", ")].filter(Boolean).join(" · ");
  const parts = [
    film.synopsis,
    facts ? `${facts}` : "",
    film.statement ? `Director's statement: ${film.statement}` : "",
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join("\n\n") : null;
}

const loose = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Blank, or the placeholder an earlier profile import wrote; anything else is the person's own. */
export const isPlaceholderSynopsis = (value: string | null) => !value || value.trim() === "" || /^FilmFreeway filmography:/i.test(value);

type Row = { id: string; title: string; logline: string | null; synopsisMd: string | null };

/**
 * Fills (never replaces) logline and synopsis of the project matching `film.title`.
 * Returns what changed, or null when no project matches.
 */
export function fillProjectDetails(
  film: { title: string; logline: string | null; synopsis: string | null; credits?: Credit[] },
  rows: Row[],
  options: { dry?: boolean } = {},
): { title: string; filled: string[] } | null {
  const key = loose(film.title);
  const row =
    rows.find((r) => loose(r.title) === key) ??
    rows.find((r) => loose(r.title).startsWith(`${key} `) || key.startsWith(`${loose(r.title)} `));
  if (!row) return null;
  const set: { logline?: string; synopsisMd?: string } = {};
  if (film.logline && !row.logline?.trim()) set.logline = film.logline;
  if (film.synopsis && isPlaceholderSynopsis(row.synopsisMd) && film.synopsis !== row.synopsisMd) set.synopsisMd = film.synopsis;
  const filled: string[] = Object.keys(set).map((k) => (k === "logline" ? "logline" : "synopsis"));
  // Credits: only the ones not already listed are added; the person's own rows stay as they are.
  const addedCredits = film.credits?.length ? addCredits(row.id, film.credits, options) : [];
  if (addedCredits.length > 0) filled.push(`${addedCredits.length} cast/crew credit${addedCredits.length === 1 ? "" : "s"}`);
  if (Object.keys(set).length > 0) {
    if (!options.dry) updateProject(row.id, set);
    if (set.logline) row.logline = set.logline;
    if (set.synopsisMd) row.synopsisMd = set.synopsisMd;
  }
  return { title: row.title, filled };
}

export function loadProjectRows(): Row[] {
  return getDb()
    .select({ id: projects.id, title: projects.title, logline: projects.logline, synopsisMd: projects.synopsisMd })
    .from(projects)
    .all();
}

export function importFilmFreewayPage(html: string, options: { dry?: boolean } = {}): ImportReport {
  const report: ImportReport = { created: [], skipped: [], errors: [] };
  const page = parseFilmFreewayPage(html);
  if (!page) {
    report.errors.push("no film title found on this page");
    return report;
  }
  const result = fillProjectDetails(
    { title: page.title, logline: page.logline, synopsis: composeSynopsis(page), credits: page.credits },
    loadProjectRows(),
    options,
  );
  if (!result) report.skipped.push(`${page.title} — no project with that title (import your submissions first)`);
  else if (result.filled.length === 0) report.skipped.push(`${result.title} — details already filled in`);
  else report.created.push(`${result.title}: filled ${result.filled.join(" and ")}`);
  return report;
}


/* ------------------------------------------------------------------ */
/* One-click fetch from the person's public FilmFreeway profile         */
/* ------------------------------------------------------------------ */

const HOST = "https://filmfreeway.com";

/** "SomeFilmmaker", "filmfreeway.com/SomeFilmmaker" or a full address → the profile's slug; null when it isn't one. */
export function profileSlug(input: string): string | null {
  const text = input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/^filmfreeway\.com\//i, "");
  const slug = text.split(/[/?#]/)[0] ?? "";
  return /^[A-Za-z0-9_.-]{2,80}$/.test(slug) ? slug : null;
}

/** The films a profile page lists, with the address of each one that has a public page. */
export function parseProfileFilms(html: string): Array<{ title: string; path: string | null }> {
  const text = decode(html.replace(/&quot;/g, '"'));
  let start = 0;
  for (;;) {
    const at = text.indexOf('"filmography":', start);
    if (at < 0) return [];
    const open = text.indexOf("{", at);
    let depth = 0;
    for (let i = open; i >= 0 && i < text.length; i++) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}" && --depth === 0) {
        try {
          const data = JSON.parse(text.slice(open, i + 1)) as { projects?: Array<{ title?: string; url?: string | null }> };
          if (Array.isArray(data.projects)) {
            return data.projects
              .filter((p) => p.title)
              .map((p) => ({
                title: (p.title ?? "").trim(),
                path: p.url && /^\/[A-Za-z0-9_.-]+$/.test(p.url) ? p.url : null,
              }));
          }
        } catch {
          // not the filmography object; keep looking
        }
        break;
      }
    }
    start = at + 1;
  }
}

type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

const browserFetch: Fetcher = (url) =>
  fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15", accept: "text/html" },
    signal: AbortSignal.timeout(15000),
    redirect: "follow",
  });

/**
 * Reads the person's public FilmFreeway profile, then each film's public page,
 * and fills blank details (see fillProjectDetails). Only filmfreeway.com is
 * contacted, one page at a time. Safe to repeat.
 */
export async function fetchFilmFreewayDetails(
  profile: string,
  options: { dry?: boolean; fetcher?: Fetcher; pauseMs?: number; onlyTitle?: string } = {},
): Promise<ImportReport> {
  const report: ImportReport = { created: [], skipped: [], errors: [] };
  const slug = profileSlug(profile);
  if (!slug) {
    report.errors.push("that doesn't look like a FilmFreeway profile address (e.g. filmfreeway.com/YourName)");
    return report;
  }
  const get = options.fetcher ?? browserFetch;
  let films: ReturnType<typeof parseProfileFilms>;
  try {
    const response = await get(`${HOST}/${slug}`);
    if (!response.ok) throw new Error(`FilmFreeway answered ${response.status}`);
    films = parseProfileFilms(await response.text());
  } catch (error) {
    report.errors.push(`couldn't read the profile: ${error instanceof Error ? error.message : String(error)}`);
    return report;
  }
  if (films.length === 0) {
    report.errors.push("no films found on that profile page (is it public?)");
    return report;
  }
  if (options.onlyTitle) {
    const key = loose(options.onlyTitle);
    const mine = films.filter((f) => {
      const k = loose(f.title);
      return k === key || k.startsWith(`${key} `) || key.startsWith(`${k} `);
    });
    if (mine.length === 0) {
      report.errors.push(`“${options.onlyTitle}” isn't on that FilmFreeway profile`);
      return report;
    }
    films = mine;
  }
  const rows = loadProjectRows();
  const pause = options.pauseMs ?? 700;
  for (const film of films) {
    if (!film.path) {
      report.skipped.push(`${film.title} — no public page on FilmFreeway`);
      continue;
    }
    try {
      const response = await get(`${HOST}${film.path}`);
      if (!response.ok) throw new Error(`answered ${response.status}`);
      const page = parseFilmFreewayPage(await response.text());
      if (!page || (!page.synopsis && !page.logline)) throw new Error("no synopsis on its page");
      const result = fillProjectDetails(
        { title: film.title, logline: page.logline, synopsis: composeSynopsis(page), credits: page.credits },
        rows,
        options,
      );
      if (!result) report.skipped.push(`${film.title} — no project with that title`);
      else if (result.filled.length === 0) report.skipped.push(`${result.title} — details already filled in`);
      else report.created.push(`${result.title}: filled ${result.filled.join(" and ")}`);
    } catch (error) {
      report.errors.push(`${film.title}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (pause > 0) await new Promise((resolve) => setTimeout(resolve, pause));
  }
  return report;
}
