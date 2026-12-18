import * as cheerio from "cheerio";

import { inferDisciplines } from "./arts-council";
import { deadlineConfidence, parseLooseDate } from "./dates";
import { fetchHtml } from "./http";
import type { ScrapedOpportunity, SourceAdapter } from "./types";

const LIST_URL = "https://www.screenireland.ie/funding";

type SchemeLink = { url: string; title: string; category?: string };

/**
 * Screen Ireland / Fís Éireann.
 *
 * Two things live on the funding page: the scheme catalogue (development,
 * production, skills, short film schemes) and an "Upcoming Application
 * Deadlines" list. The deadline list carries no links, so entries are matched
 * back to catalogue links by title.
 */
export const screenIrelandAdapter: SourceAdapter = {
  key: "screen_ireland",
  label: "Fís Éireann / Screen Ireland",
  notes: "Expects the scheme catalogue anchors plus the 'Upcoming Application Deadlines' list.",

  fetch(ctx) {
    return fetchHtml(LIST_URL, ctx);
  },

  parse(html) {
    const $ = cheerio.load(html);
    const links = collectSchemeLinks($);
    const byUrl = new Map<string, ScrapedOpportunity>();

    // 1. The catalogue: every scheme becomes an opportunity, even without a date.
    for (const link of links) {
      byUrl.set(link.url, {
        title: link.title,
        url: link.url,
        kind: "scheme",
        status: "unknown",
        summary: link.category ? `Fís Éireann / Screen Ireland — ${link.category}` : undefined,
        disciplines: inferDisciplines(`${link.category ?? ""} ${link.title}`),
        confidence: 0.6,
      });
    }

    // 2. The deadlines list: enrich the matching catalogue entry, or add it.
    const deadlineList = $("h2")
      .filter((_, el) => /upcoming application deadlines/i.test($(el).text()))
      .first()
      .nextAll("ul")
      .first();

    deadlineList.find("li").each((_, element) => {
      const $item = $(element);
      const title = $item.find("h3").first().text().trim();
      if (!title) return;

      const day = $item.find(".date .day").first().text().trim();
      const month = $item.find(".date .month").first().text().trim();
      const deadlineText = [day, month].filter(Boolean).join(" ").trim();

      const parsed = parseLooseDate(deadlineText);
      const match = matchScheme(links, title);
      const url = match?.url ?? `${LIST_URL}#${slugify(title)}`;

      const existing = byUrl.get(url);
      const disciplines = existing?.disciplines?.length
        ? existing.disciplines
        : inferDisciplines(title);

      byUrl.set(url, {
        title: existing?.title ?? title,
        url,
        kind: "scheme",
        status: "open",
        summary: existing?.summary,
        disciplines,
        closesAt: parsed.date,
        deadlineNote: deadlineText.length > 0 ? deadlineText : undefined,
        confidence: parsed.date ? deadlineConfidence(parsed) : 0.5,
      });
    });

    return [...byUrl.values()];
  },
};

function collectSchemeLinks($: cheerio.CheerioAPI): SchemeLink[] {
  const links: SchemeLink[] = [];
  const seen = new Set<string>();

  const add = (href: string, rawTitle: string, category?: string) => {
    if (!href) return;

    let url: string;
    try {
      url = new URL(href, LIST_URL).toString();
    } catch {
      return;
    }
    if (!url.startsWith("https://www.screenireland.ie/funding/")) return;

    const path = new URL(url).pathname;
    if (/\/funding\/?$/.test(path)) return;
    if (/funding-process|making-an-application|principles|regulations|technical-faqs|faq|news/i.test(path)) {
      return;
    }

    const title = rawTitle
      .replace(/[→›»]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    if (title.length < 4 || seen.has(url)) return;
    if (/^(read more|apply|make an application|find out more|view all|this page|here)$/i.test(title)) {
      return;
    }

    seen.add(url);
    links.push({ url, title, category });
  };

  // Scope to the funding category blocks: nav dropdowns also link into /funding/.
  const listings = $(".film-listing");
  if (listings.length > 0) {
    listings.each((_, element) => {
      const $block = $(element);
      const category = $block.find("h3").first().text().trim() || undefined;
      $block
        .find("li a[href]")
        .each((__, anchor) => add($(anchor).attr("href") ?? "", $(anchor).text(), category));
    });
  }

  // Structural fallback: if the category blocks are ever removed, still collect
  // the scheme anchors rather than returning nothing.
  if (links.length === 0) {
    $('a[href*="/funding/"]').each((_, anchor) =>
      add($(anchor).attr("href") ?? "", $(anchor).text()),
    );
  }

  return links;
}

/** Deadline entries have no link, so match them against catalogue titles. */
function matchScheme(links: SchemeLink[], deadlineTitle: string): SchemeLink | undefined {
  const needle = normalise(deadlineTitle);
  return (
    links.find((link) => normalise(link.title) === needle) ??
    links.find((link) => normalise(link.title).startsWith(needle)) ??
    links.find((link) => needle.startsWith(normalise(link.title))) ??
    links.find((link) => normalise(link.title).includes(needle))
  );
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/20\d{2}\s*[-–]\s*(20\d{2})?/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
