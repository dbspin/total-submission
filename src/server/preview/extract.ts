import * as cheerio from "cheerio";
import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "../format";
import type { AnyNode, Element } from "domhandler";

/**
 * Turns a web page into a short "reader view": the title, a few facts and the
 * body text as headings, paragraphs and bullets. Used to preview the original
 * advert or scheme page inside the app without opening a browser.
 *
 * Structured data wins when the page has it: job boards nearly all publish a
 * schema.org JobPosting with the full advert in it. Otherwise the block of the
 * page with the most paragraph text is taken as the article, the way reader
 * modes do it.
 */

export type PreviewBlock = { type: "h" | "p" | "li"; text: string };

export type PagePreview = {
  url: string;
  title: string | null;
  siteName: string | null;
  facts: Array<{ label: string; value: string }>;
  blocks: PreviewBlock[];
  /** Whether the site lets other pages show it in a frame (no X-Frame-Options / frame-ancestors block). */
  frameable: boolean;
  /** "structured" when the text came from the page's JobPosting/Event data, "page" when read from the HTML. */
  from: "structured" | "page" | "summary";
};

const MAX_BLOCKS = 160;
const MAX_CHARS = 20_000;

const NOISE_SELECTOR = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "iframe",
  "form",
  "button",
  "nav",
  "header",
  "footer",
  "aside",
  "dialog",
  "[aria-hidden='true']",
  "[hidden]",
  "[role='navigation']",
  "[role='banner']",
  "[role='contentinfo']",
  "[role='dialog']",
].join(",");

const NOISE_NAME = /cookie|consent|gdpr|newsletter|subscribe|share|social|breadcrumb|related|sidebar|menu|navbar|footer|header|banner|popup|modal|promo|advert(?!isement-text)/i;

function clean(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function oneLine(text: string): string {
  return clean(text).replace(/\n+/g, " ");
}

/** Walks an element in document order, emitting headings, paragraphs and list items. */
function collectBlocks($: cheerio.CheerioAPI, root: AnyNode): PreviewBlock[] {
  const blocks: PreviewBlock[] = [];
  const seen = new Set<string>();
  let chars = 0;

  const push = (type: PreviewBlock["type"], raw: string) => {
    const text = oneLine(raw);
    if (!text || text.length < 2) return;
    const key = `${type}:${text}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (blocks.length >= MAX_BLOCKS || chars >= MAX_CHARS) return;
    blocks.push({ type, text });
    chars += text.length;
  };

  const BLOCK_TAGS = new Set([
    "p", "div", "section", "article", "main", "ul", "ol", "li", "table", "tr", "td", "th",
    "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "dl", "dt", "dd", "br", "pre",
  ]);

  // Inline text that sits directly in a container (no <p> around it) still counts.
  let pending = "";
  const flush = () => {
    if (pending.trim()) push("p", pending);
    pending = "";
  };

  const walk = (node: AnyNode) => {
    if (node.type === "text") {
      pending += (node as unknown as { data: string }).data;
      return;
    }
    if (node.type !== "tag") return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      flush();
      push("h", $(el).text());
      return;
    }
    if (tag === "li" || tag === "dt" || tag === "dd") {
      flush();
      // A list item that holds its own nested list: take its own line, then recurse.
      const nested = $(el).children("ul,ol");
      if (nested.length) {
        const own = $(el).clone();
        own.children("ul,ol").remove();
        push("li", own.text());
        nested.each((_, child) => walk(child));
      } else {
        push("li", $(el).text());
      }
      return;
    }
    if (tag === "p" || tag === "blockquote" || tag === "pre") {
      flush();
      push("p", $(el).text());
      return;
    }
    if (tag === "br") {
      flush();
      return;
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) flush();
    for (const child of el.children) walk(child);
    if (isBlock) flush();
  };

  walk(root);
  flush();
  return blocks;
}

function htmlToBlocks(html: string): PreviewBlock[] {
  // JSON-LD descriptions are sometimes HTML, sometimes plain text with newlines.
  const looksLikeHtml = /<\w+[^>]*>/.test(html);
  if (!looksLikeHtml) {
    return html
      .split(/\n{1,}/)
      .map((line) => oneLine(line))
      .filter(Boolean)
      .map((text) => (/^[-•*·]\s+/.test(text) ? { type: "li", text: text.replace(/^[-•*·]\s+/, "") } : { type: "p", text }) as PreviewBlock)
      .slice(0, MAX_BLOCKS);
  }
  const $ = cheerio.load(`<div id="__root">${html}</div>`);
  return collectBlocks($, $("#__root").get(0)!);
}

type JsonLd = Record<string, unknown>;

function flattenLd(value: unknown, out: JsonLd[] = []): JsonLd[] {
  if (Array.isArray(value)) {
    for (const item of value) flattenLd(item, out);
  } else if (value && typeof value === "object") {
    const obj = value as JsonLd;
    out.push(obj);
    if (obj["@graph"]) flattenLd(obj["@graph"], out);
  }
  return out;
}

function typeOf(obj: JsonLd): string[] {
  const t = obj["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

function str(value: unknown): string | null {
  if (typeof value === "string") return oneLine(value) || null;
  if (typeof value === "number") return String(value);
  if (value && typeof value === "object" && "name" in value) return str((value as JsonLd).name);
  return null;
}

function formatDay(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return oneLine(value);
  return fmtDate(date, getFormatPrefs(), { day: "numeric", month: "short", year: "numeric" });
}

function placeOf(value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (!first || typeof first !== "object") return str(first);
  const obj = first as JsonLd;
  const address = (obj.address ?? obj) as JsonLd | string;
  if (typeof address === "string") return oneLine(address);
  const parts = [address.addressLocality, address.addressRegion, address.addressCountry]
    .map((part) => str(part))
    .filter(Boolean);
  return parts.length ? [...new Set(parts)].join(", ") : str(obj.name);
}

function salaryOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return str(value);
  const obj = value as JsonLd;
  const currency = typeof obj.currency === "string" ? `${obj.currency} ` : "";
  const amount = obj.value as JsonLd | number | string | undefined;
  if (amount && typeof amount === "object") {
    const min = amount.minValue ?? amount.value;
    const max = amount.maxValue;
    const unit = typeof amount.unitText === "string" ? ` / ${amount.unitText.toLowerCase()}` : "";
    if (min == null && max == null) return null;
    return `${currency}${[min, max].filter((x) => x != null).map(amountText).join("–")}${unit}`;
  }
  return amount != null ? `${currency}${amountText(amount)}` : null;
}

function amountText(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? new Intl.NumberFormat(getFormatPrefs().locale).format(n) : String(value);
}

function employmentOf(value: unknown): string | null {
  const list = (Array.isArray(value) ? value : [value]).filter((x): x is string => typeof x === "string");
  if (list.length === 0) return null;
  return list
    .map((x) => x.replace(/_/g, " ").toLowerCase())
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join(", ");
}

function fromStructuredData($: cheerio.CheerioAPI) {
  const items: JsonLd[] = [];
  $("script[type='application/ld+json']").each((_, el) => {
    try {
      flattenLd(JSON.parse($(el).text()), items);
    } catch {
      // Malformed JSON-LD is common; ignore it.
    }
  });

  const posting = items.find((item) => typeOf(item).includes("JobPosting"));
  if (posting && typeof posting.description === "string" && posting.description.length > 80) {
    const facts = [
      { label: "Employer", value: str(posting.hiringOrganization) },
      { label: "Where", value: placeOf(posting.jobLocation) ?? (posting.jobLocationType === "TELECOMMUTE" ? "Remote" : null) },
      { label: "Salary", value: salaryOf(posting.baseSalary) },
      { label: "Type", value: employmentOf(posting.employmentType) },
      { label: "Posted", value: formatDay(posting.datePosted) },
      { label: "Closes", value: formatDay(posting.validThrough) },
    ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));
    return { title: str(posting.title), facts, blocks: htmlToBlocks(posting.description) };
  }

  const event = items.find((item) => typeOf(item).some((t) => /Event$/.test(t)));
  if (event && typeof event.description === "string" && event.description.length > 80) {
    const facts = [
      { label: "When", value: formatDay(event.startDate) },
      { label: "Where", value: placeOf(event.location) },
    ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));
    return { title: str(event.name), facts, blocks: htmlToBlocks(event.description) };
  }
  return null;
}

/** Picks the element holding most of the page's paragraph text. */
function mainContent($: cheerio.CheerioAPI): AnyNode | null {
  const scores = new Map<Element, number>();
  $("p, li, pre, blockquote").each((_, el) => {
    const text = oneLine($(el).text());
    if (text.length < 25) return;
    const linkText = oneLine($(el).find("a").text()).length;
    if (linkText / text.length > 0.5) return;
    const score = 1 + Math.min(text.length, 600) / 100 + (text.match(/[,.;]/g)?.length ?? 0) * 0.3;
    let parent = el.parent as Element | null;
    let weight = 1;
    for (let depth = 0; parent && parent.type === "tag" && depth < 3; depth += 1) {
      scores.set(parent, (scores.get(parent) ?? 0) + score * weight);
      weight /= 2;
      parent = parent.parent as Element | null;
    }
  });

  let best: Element | null = null;
  let bestScore = 0;
  for (const [el, score] of scores) {
    if (score > bestScore) {
      best = el;
      bestScore = score;
    }
  }
  if (!best) return null;

  // Widen to the nearest article/main around the winner, if there is one: it
  // usually holds the headings that sit outside the paragraph container.
  const wider = $(best).closest("article, main, [role='main']").get(0);
  return wider ?? best;
}

export function frameableFrom(headers: Headers): boolean {
  const xfo = headers.get("x-frame-options")?.toLowerCase() ?? "";
  if (xfo.includes("deny") || xfo.includes("sameorigin")) return false;
  const csp = headers.get("content-security-policy")?.toLowerCase() ?? "";
  const ancestors = csp.split(";").map((part) => part.trim()).find((part) => part.startsWith("frame-ancestors"));
  if (ancestors) {
    const sources = ancestors.split(/\s+/).slice(1);
    // Our app runs on localhost, so only a wildcard lets it frame the page.
    if (!sources.includes("*")) return false;
  }
  return true;
}

export function extractPreview(html: string, url: string, frameable: boolean): PagePreview {
  const $ = cheerio.load(html);
  const meta = (name: string) =>
    $(`meta[property='${name}'], meta[name='${name}']`).first().attr("content")?.trim() || null;

  let host: string | null = null;
  try {
    host = new URL(url).host.replace(/^www\./, "");
  } catch {
    host = null;
  }
  const siteName = meta("og:site_name") ?? host;
  const pageTitle = meta("og:title") ?? (oneLine($("title").first().text()) || null);

  const structured = fromStructuredData($);
  if (structured && structured.blocks.length > 0) {
    return {
      url,
      title: structured.title ?? pageTitle,
      siteName,
      facts: structured.facts,
      blocks: structured.blocks,
      frameable,
      from: "structured",
    };
  }

  $(NOISE_SELECTOR).remove();
  $("[class], [id]").each((_, el) => {
    const name = `${$(el).attr("class") ?? ""} ${$(el).attr("id") ?? ""}`;
    // Only strip small chrome blocks: a whole-page wrapper called "page-header-layout" must survive.
    if (NOISE_NAME.test(name) && oneLine($(el).text()).length < 1500) $(el).remove();
  });

  const root = mainContent($);
  let blocks = root ? collectBlocks($, root) : [];
  // Drop the page title if it is repeated as the first heading.
  if (blocks[0]?.type === "h" && pageTitle && pageTitle.includes(blocks[0].text)) blocks = blocks.slice(1);

  if (blocks.length > 0) {
    return { url, title: pageTitle, siteName, facts: [], blocks, frameable, from: "page" };
  }

  const description = meta("og:description") ?? meta("description");
  return {
    url,
    title: pageTitle,
    siteName,
    facts: [],
    blocks: description ? [{ type: "p", text: oneLine(description) }] : [],
    frameable,
    from: "summary",
  };
}
