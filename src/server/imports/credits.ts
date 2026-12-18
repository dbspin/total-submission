import type { Credit } from "../projects/cast-crew";

/**
 * Reads credits from pages and text the person supplies.
 *
 * IMDb: its conditions of use forbid scraping and automated fetching, so the app
 * never contacts imdb.com. The person saves the film's "Full cast & crew" page
 * themselves (browser: File → Save Page As, or select all and copy) and picks
 * that file or pastes the text; we read it locally.
 *
 * FilmFreeway: the film's public page, already fetched by "Fetch film details".
 */

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (v: string) =>
  v
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z#0-9]+);/gi, (w, n) => entities[n.toLowerCase()] ?? w);
const text = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const tidyRole = (r: string) => r.replace(/\s*[:：]\s*$/, "").replace(/\s+/g, " ").trim();
/** IMDb headings → the role a person would write: "Directed by" → Director. */
const deptRole = (heading: string) =>
  tidyRole(heading)
    .replace(/\s+by$/i, "")
    .replace(/^Directed$/i, "Director")
    .replace(/^Written$/i, "Writer")
    .replace(/^Produced$/i, "Producer")
    .replace(/^Film Editing$/i, "Editor")
    .replace(/^Cinematography$/i, "Cinematographer");

type LdPerson = string | { name?: string } | Array<string | { name?: string }> | undefined;
const ldNames = (value: LdPerson): string[] =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .map((p) => (typeof p === "string" ? p : p?.name ?? ""))
    .map((n) => decode(n).trim())
    .filter(Boolean);

/** schema.org Movie JSON-LD (both sites embed one): director, creator/writer, actor. */
function fromJsonLd(html: string): Credit[] {
  const out: Credit[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    for (const node of Array.isArray(data) ? data : [data]) {
      const o = node as { director?: LdPerson; creator?: LdPerson; author?: LdPerson; actor?: LdPerson; producer?: LdPerson };
      if (!o || typeof o !== "object") continue;
      const creators = (Array.isArray(o.creator) ? o.creator : o.creator ? [o.creator] : []).filter(
        (c) => typeof c === "string" || (c as { "@type"?: string })["@type"] !== "Organization",
      );
      for (const n of ldNames(o.director)) out.push({ role: "Director", name: n });
      for (const n of ldNames(o.author)) out.push({ role: "Writer", name: n });
      for (const n of ldNames(creators as LdPerson)) out.push({ role: "Writer", name: n });
      for (const n of ldNames(o.producer)) out.push({ role: "Producer", name: n });
      for (const n of ldNames(o.actor)) out.push({ role: "Cast", name: n });
    }
  }
  return out;
}

/**
 * IMDb "Full cast & crew" page, saved as HTML: department headings followed by
 * name links (crew, "Name ... Role" rows) and a cast table ("Name ... Character").
 */
function fromImdbHtml(html: string): Credit[] {
  const out: Credit[] = [];
  // Newer layout: __NEXT_DATA__ holds the credit categories as JSON.
  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (next) {
    try {
      const data = JSON.parse(next);
      const walk = (node: unknown, category: string | null) => {
        if (Array.isArray(node)) return node.forEach((n) => walk(n, category));
        if (!node || typeof node !== "object") return;
        const o = node as Record<string, unknown>;
        const grouping = (o.grouping as { text?: string } | undefined)?.text;
        const cat = typeof grouping === "string" ? grouping : category;
        const name = (o.name as { nameText?: { text?: string } } | undefined)?.nameText?.text;
        if (typeof name === "string" && name) {
          const attrs = (o.attributes as Array<{ text?: string }> | undefined)?.map((a) => a.text).filter(Boolean);
          const chars = (o.characters as Array<{ name?: string }> | undefined)?.map((c) => c.name).filter(Boolean);
          const role = chars?.length ? chars.join(" / ") : cat ?? "";
          out.push({ role: tidyRole(`${role}${attrs?.length && !chars?.length ? ` (${attrs.join(", ")})` : ""}`), name });
          return;
        }
        for (const v of Object.values(o)) walk(v, cat);
      };
      walk(data, null);
      if (out.length > 0) return out;
    } catch {
      // fall through to the table layout
    }
  }
  // Classic layout: <h4 class="dataHeaderWithBorder">Directed by</h4><table class="simpleCreditsTable">…
  for (const sec of html.matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>\s*<table[^>]*>([\s\S]*?)<\/table>/gi)) {
    const dept = deptRole(text(sec[1]));
    for (const row of sec[2].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => text(c[1])).filter((c) => c && c !== "...");
      if (cells.length === 0) continue;
      const [name, extra] = cells;
      out.push({ role: tidyRole(extra && /cast/i.test(dept) ? extra : extra || dept), name });
    }
  }
  const cast = html.match(/<table class="cast_list">([\s\S]*?)<\/table>/i)?.[1];
  if (cast) {
    for (const row of cast.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const name = text(row[1].match(/<td[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "");
      const character = text(row[1].match(/<td class="character">([\s\S]*?)<\/td>/i)?.[1] ?? "");
      if (name) out.push({ role: character || "Cast", name });
    }
  }
  return out;
}

const DEPARTMENT = /^(directed|written|produced|cast|casting|music|cinematography|film editing|editing|production design|art direction|costume|makeup|sound|visual effects|stunts|animation|camera|second unit|art department|script|thanks|other crew|additional crew)\b/i;

/**
 * Text pasted from IMDb's full credits, or typed as `Role: Name` / `Name ... Role`
 * lines. Section headings ("Directed by", "Cast", …) set the role of bare names.
 */
export function parseCreditsText(input: string): Credit[] {
  const out: Credit[] = [];
  let section = "";
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line || line.length > 120) continue;
    const dots = line.split(/\s+(?:\.{2,}|…|—|–| as )\s+/);
    if (dots.length === 2 && !DEPARTMENT.test(line)) {
      // "Name ... Character" in the cast section, "Name ... Role" elsewhere
      out.push({ role: tidyRole(dots[1]), name: dots[0] });
      continue;
    }
    const colon = line.match(/^([^:]{2,40}):\s*(.+)$/);
    if (colon && !/^https?$/i.test(colon[1])) {
      for (const name of colon[2].split(/\s*(?:,|&| and )\s*/).filter(Boolean)) out.push({ role: tidyRole(colon[1]), name });
      continue;
    }
    if (DEPARTMENT.test(line) && line.split(" ").length <= 6) {
      section = deptRole(line);
      continue;
    }
    if (section && /^[\p{L}][\p{L}.'’-]*(?: [\p{L}][\p{L}.'’-]*){0,3}$/u.test(line)) out.push({ role: section, name: line });
  }
  return out;
}

/** Credits from a saved IMDb page (HTML) or pasted/plain text. */
export function parseImdbCredits(input: string): Credit[] {
  const isHtml = /<(html|body|script|table|div)\b/i.test(input.slice(0, 5000));
  const list = isHtml ? [...fromImdbHtml(input), ...fromJsonLd(input)] : parseCreditsText(input);
  const seen = new Set<string>();
  return list.filter((c) => {
    const k = `${c.role.toLowerCase()}|${c.name.toLowerCase()}`;
    if (!c.name || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Credits from a FilmFreeway project page. Looks for a credits block of
 * role/name pairs (any element whose class mentions credit/crew/cast with a
 * role label and a name), then falls back to schema.org data.
 */
export function parseFilmFreewayCredits(html: string): Credit[] {
  const out: Credit[] = [];
  const blocks = html.matchAll(/<(?:div|li|tr|p)\b[^>]*class=["'][^"']*(?:Credit|credit|crew|Crew|cast|Cast)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|li|tr|p)>/g);
  for (const b of blocks) {
    const inner = b[1];
    const role = text(inner.match(/<[^>]*class=["'][^"']*(?:role|Role|title|Title|label|Label)[^"']*["'][^>]*>([\s\S]*?)<\/[a-z]+>/)?.[1] ?? "");
    const name = text(
      inner.match(/<[^>]*class=["'][^"']*(?:name|Name|person|Person)[^"']*["'][^>]*>([\s\S]*?)<\/[a-z]+>/)?.[1] ??
        inner.match(/<a\b[^>]*>([\s\S]*?)<\/a>/)?.[1] ??
        "",
    );
    if (role && name && role.length < 60 && name.length < 80 && role !== name) out.push({ role: tidyRole(role), name });
  }
  if (out.length === 0) out.push(...fromJsonLd(html));
  const seen = new Set<string>();
  return out.filter((c) => (seen.has(`${c.role}|${c.name}`) ? false : (seen.add(`${c.role}|${c.name}`), true)));
}
