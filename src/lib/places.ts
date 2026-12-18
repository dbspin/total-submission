/**
 * "My places": cities and regions a person adds themselves, each with a few
 * links to job boards, funders and event listings (and, if the site has one,
 * an RSS or iCal feed).
 *
 * This file is free of server code so the Settings form, the pack importer and
 * the server can all share one set of rules. Everything that comes from a file
 * or a form passes through `cleanPlace`, which is the only gate: it limits
 * lengths, accepts only http(s) links and drops anything else.
 */

export const PLACE_LINK_KINDS = ["jobs", "funding", "training", "events"] as const;
export type PlaceLinkKind = (typeof PLACE_LINK_KINDS)[number];

export const PLACE_LINK_LABELS: Record<PlaceLinkKind, string> = {
  jobs: "Jobs",
  funding: "Funding",
  training: "Training",
  events: "Events",
};

export type PlaceLink = {
  /** Stable within its place, so a source can keep its history when edited. */
  id: string;
  kind: PlaceLinkKind;
  label: string;
  /** The page a person opens. Always shown as a link. */
  url: string;
  /** An RSS, Atom or iCal feed the app may read by itself. Optional. */
  feedUrl?: string;
};

export type Place = {
  /** Slug such as `lisbon-pt`. Also the city key on events. */
  id: string;
  name: string;
  /** Two-letter ISO country code, upper case. */
  country: string;
  /** IANA zone such as `Europe/Lisbon`; used to read event times. */
  timeZone?: string;
  /** Comma-separated words; a feed item must mention one to be kept. */
  searchWords?: string;
  links: PlaceLink[];
};

export const PACK_FORMAT = "total-submission-places";
export const PACK_VERSION = 1;

export const MAX_PLACES = 200;
export const MAX_LINKS_PER_PLACE = 24;

/** Countries offered in the form. Any ISO code in a pack is also accepted. */
export const COUNTRY_CODES_OFFERED = [
  "IE", "GB", "DE", "FR", "NL", "BE", "LU", "ES", "PT", "IT", "AT", "CH", "DK", "SE",
  "NO", "FI", "IS", "PL", "CZ", "SK", "HU", "RO", "BG", "GR", "HR", "SI", "RS", "EE",
  "LV", "LT", "UA", "TR", "GE", "AM", "US", "CA", "MX", "BR", "AR", "CL", "CO", "AU",
  "NZ", "ZA", "NG", "KE", "EG", "MA", "IL", "IN", "JP", "KR", "CN", "HK", "SG", "TH",
] as const;

const regionNames =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

/** "PT" becomes "Portugal"; unknown codes come back unchanged. */
export function countryLabel(code: string): string {
  if (code === "GB") return "UK";
  if (code === "REMOTE") return "Remote";
  if (code === "OTHER") return "Elsewhere";
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function placeId(name: string, country: string): string {
  return `${slugify(name) || "place"}-${country.toLowerCase()}`;
}

function text(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  // Control characters have no place in a name or a link.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Addresses on this computer or its local network. A pack from a stranger must
 * not be able to make the app read them, so they are refused outright.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) return host.includes(":");
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return !host.includes(".") && !host.includes(":") ? true : false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/** Returns a clean http(s) URL, or null. Credentials in the URL are refused. */
export function cleanUrl(value: unknown): string | null {
  const raw = text(value, 600);
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    if (isPrivateHost(url.hostname)) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function validTimeZone(value: unknown): string | undefined {
  const zone = text(value, 60);
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

export type PlaceProblem = string;

/**
 * Cleans one place from untrusted input. Returns the place and a list of
 * things that were dropped, or null if there is nothing usable (no name or
 * country).
 */
export function cleanPlace(
  input: unknown,
): { place: Place; problems: PlaceProblem[] } | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const name = text(raw.name, 80);
  const country = text(raw.country, 12).toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(country)) return null;

  const problems: PlaceProblem[] = [];
  const links: PlaceLink[] = [];
  const seen = new Set<string>();
  const rawLinks = Array.isArray(raw.links) ? raw.links.slice(0, MAX_LINKS_PER_PLACE) : [];

  for (const entry of rawLinks) {
    if (!entry || typeof entry !== "object") continue;
    const link = entry as Record<string, unknown>;
    const kind = PLACE_LINK_KINDS.find((candidate) => candidate === link.kind);
    const url = cleanUrl(link.url);
    if (!kind || !url) {
      problems.push(`${name}: skipped a link that wasn't a web address (http or https)`);
      continue;
    }
    const feedRaw = link.feedUrl;
    const feedUrl = cleanUrl(feedRaw) ?? undefined;
    if (feedRaw && !feedUrl) problems.push(`${name}: ignored a feed address that wasn't a web link`);
    const key = `${kind}|${url}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = text(link.id, 40).replace(/[^a-z0-9-]/gi, "") || `l${links.length + 1}`;
    links.push({
      id: links.some((existing) => existing.id === id) ? `${id}-${links.length + 1}` : id,
      kind,
      label: text(link.label, 80) || `${PLACE_LINK_LABELS[kind]} in ${name}`,
      url,
      ...(feedUrl ? { feedUrl } : {}),
    });
  }

  return {
    place: {
      id: placeId(name, country),
      name,
      country,
      ...(validTimeZone(raw.timeZone) ? { timeZone: validTimeZone(raw.timeZone) } : {}),
      ...(text(raw.searchWords, 200) ? { searchWords: text(raw.searchWords, 200) } : {}),
      links,
    },
    problems,
  };
}

/** Words a feed item must mention (any one of them), lower-cased. */
export function searchWordList(words: string | undefined): string[] {
  return (words ?? "")
    .split(/[,;\n]/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 20);
}

export type PackFile = {
  format: typeof PACK_FORMAT;
  version: number;
  /** Free text: who made it and what it covers. Shown on import. */
  title?: string;
  description?: string;
  /** True for the example pack that ships in the repository. */
  example?: boolean;
  places: Array<Omit<Place, "id"> & { id?: string }>;
};

/** Turns places into a pack file. Nothing personal is in a place. */
export function buildPack(places: Place[], title?: string): PackFile {
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    ...(title ? { title } : {}),
    places: places.map(({ id, ...rest }) => ({ id, ...rest })),
  };
}

export type PackParse =
  | { ok: true; places: Place[]; title?: string; example: boolean; problems: PlaceProblem[] }
  | { ok: false; error: string };

/** Reads a pack from text. Accepts only what `cleanPlace` accepts. */
export function parsePack(textInput: string): PackParse {
  if (textInput.length > 1_000_000) return { ok: false, error: "That file is too large for a places pack." };
  let data: unknown;
  try {
    data = JSON.parse(textInput);
  } catch {
    return { ok: false, error: "That file isn't a places pack (it isn't JSON)." };
  }
  if (!data || typeof data !== "object" || (data as { format?: unknown }).format !== PACK_FORMAT) {
    return { ok: false, error: "That file isn't a Total Submission places pack." };
  }
  const file = data as Record<string, unknown>;
  if (typeof file.version === "number" && file.version > PACK_VERSION) {
    return { ok: false, error: "This pack was made by a newer version of the app. Update the app first." };
  }
  if (!Array.isArray(file.places)) return { ok: false, error: "The pack has no places in it." };

  const places: Place[] = [];
  const problems: PlaceProblem[] = [];
  for (const entry of file.places.slice(0, MAX_PLACES)) {
    const cleaned = cleanPlace(entry);
    if (!cleaned) {
      problems.push("Skipped a place with no name or no two-letter country code");
      continue;
    }
    places.push(cleaned.place);
    problems.push(...cleaned.problems);
  }
  return {
    ok: true,
    places,
    title: text(file.title, 120) || undefined,
    example: file.example === true,
    problems,
  };
}
