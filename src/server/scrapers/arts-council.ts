import * as cheerio from "cheerio";

import { deadlineConfidence, parseLooseDate } from "./dates";
import { fetchHtml } from "./http";
import type { ScrapedOpportunity, SourceAdapter } from "./types";

const LIST_URL = "https://www.artscouncil.ie/funding/";

/**
 * Arts Council of Ireland.
 *
 * Each scheme is rendered as a card linking to /funding-opportunities/<slug>/,
 * containing an audience chip ("Individual", "Organisation", …), an
 * "Applications open" / "Closing: 19 Nov" pair, a title and a summary.
 */
export const artsCouncilAdapter: SourceAdapter = {
  key: "arts_council",
  label: "Arts Council of Ireland",
  notes: "Expects cards linking to /funding-opportunities/ with a 'Closing:' chip.",

  fetch(ctx) {
    return fetchHtml(LIST_URL, ctx);
  },

  parse(html) {
    const $ = cheerio.load(html);
    const found = new Map<string, ScrapedOpportunity>();

    $('a[href*="/funding-opportunities/"]').each((_, element) => {
      const $card = $(element);
      const title = $card.find("p.h4").first().text().trim();
      if (!title) return;

      const href = $card.attr("href");
      if (!href) return;
      const url = new URL(href, LIST_URL).toString();

      const chips = $card
        .find("span")
        .toArray()
        .map((span) => $(span).text().trim())
        .filter((text) => text.length > 0);

      const closingText = chips.find((text) => /^closing:/i.test(text)) ?? null;
      const openedText = chips.find((text) => /open/i.test(text) && !/closing/i.test(text)) ?? null;
      const audience = chips.find((text) =>
        /^(individual|organisation|individual & organisation|both)$/i.test(text),
      );

      const description = $card.find("p.mb-6").first().text().trim();
      const deadlineSource = closingText ? closingText.replace(/^closing:\s*/i, "") : "";
      const parsed = parseLooseDate(deadlineSource);

      const isClosed = /closed|passed|no longer accepting/i.test(closingText ?? "");

      found.set(url, {
        title,
        url,
        kind: "scheme",
        summary: description.length > 0 ? description : undefined,
        status: isClosed ? "closed" : closingText ? "open" : "unknown",
        opensAt: openedText ? null : null,
        closesAt: parsed.date,
        deadlineNote: closingText ?? undefined,
        eligibilityMd: audience ? `Audience listed on the Arts Council site: ${audience}.` : undefined,
        disciplines: inferDisciplines(title),
        confidence: closingText ? deadlineConfidence(parsed) : 0.5,
      });
    });

    return [...found.values()];
  },
};

/** Cheap keyword pass so deadline rows carry the right discipline tags. */
export function inferDisciplines(text: string): ScrapedOpportunity["disciplines"] {
  const haystack = text.toLowerCase();
  const map: Array<[string, string]> = [
    ["film", "film"],
    ["theatre", "theatre"],
    ["literature", "literature"],
    ["poetry", "poetry"],
    ["dance", "multidisciplinary"],
    ["music", "music"],
    ["visual", "visual"],
    ["circus", "multidisciplinary"],
    ["opera", "music"],
    ["festival", "multidisciplinary"],
    ["architecture", "visual"],
    ["documentary", "documentary"],
    ["animation", "animation"],
    ["television", "tv"],
    ["tv drama", "tv"],
  ];

  const hits = new Set<string>();
  for (const [needle, discipline] of map) {
    if (haystack.includes(needle)) hits.add(discipline);
  }
  return [...hits] as ScrapedOpportunity["disciplines"];
}
