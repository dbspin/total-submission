import * as cheerio from "cheerio";

import { searchWordList } from "@/lib/places";

/**
 * The one generic reader for RSS 2.0 and Atom feeds. It reads titles, links,
 * dates and short descriptions and nothing else, so it needs no per-site code:
 * a feed that follows either standard works.
 *
 * iCalendar feeds are read by the Events pipeline's existing parser.
 */

export type FeedItem = {
  id: string;
  title: string;
  /** Absolute link to the item's own page. */
  url: string;
  summary: string;
  published: Date | null;
  author: string;
  categories: string[];
};

function plain(value: string): string {
  return value
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h\d)>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function absoluteLink(href: string, base: string): string | null {
  try {
    const url = new URL(href.trim(), base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function parseDate(value: string): Date | null {
  if (!value.trim()) return null;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

/** True when the text looks like a feed rather than a web page. */
export function looksLikeFeed(body: string): boolean {
  return /<(rss|feed|rdf:RDF)\b/i.test(body.slice(0, 2000));
}

export function parseFeed(body: string, feedUrl: string): FeedItem[] {
  if (!looksLikeFeed(body)) return [];
  const $ = cheerio.load(body, { xmlMode: true });
  const items: FeedItem[] = [];

  $("item, entry")
    .slice(0, 200)
    .each((_, node) => {
      const item = $(node);
      const title = plain(item.children("title").first().text());

      // RSS puts the address in <link>text</link>; Atom in <link href="…"/>.
      let href = "";
      item.children("link").each((__, link) => {
        const element = $(link);
        const rel = element.attr("rel");
        const candidate = element.attr("href") ?? element.text();
        if (candidate && (!href || rel === "alternate")) href = candidate;
      });
      if (!href) href = item.children("guid").first().text();
      const url = href ? absoluteLink(href, feedUrl) : null;
      if (!title || !url) return;

      const summary = plain(
        item.children("description, summary, content\\:encoded, content").first().text(),
      ).slice(0, 1200);
      const published = parseDate(
        item.children("pubDate, published, updated, dc\\:date").first().text(),
      );
      items.push({
        id: item.children("guid, id").first().text().trim() || url,
        title: title.slice(0, 300),
        url,
        summary,
        published,
        author: plain(item.children("author name, author, dc\\:creator").first().text()).slice(0, 120),
        categories: item
          .children("category")
          .map((__, category) => plain($(category).attr("term") ?? $(category).text()))
          .get()
          .filter(Boolean)
          .slice(0, 8),
      });
    });

  return items;
}

/**
 * Keeps items that mention one of the place's search words (any one). With no
 * words, everything is kept.
 */
export function filterByWords(items: FeedItem[], wordsText: string | undefined): FeedItem[] {
  const words = searchWordList(wordsText);
  if (words.length === 0) return items;
  return items.filter((item) => {
    const haystack = `${item.title} ${item.summary} ${item.categories.join(" ")}`.toLowerCase();
    return words.some((word) => haystack.includes(word));
  });
}
