import * as cheerio from "cheerio";

import { fetchDocument } from "../../scrapers/http";
import type { JobBoardAdapter, ScrapedJob } from "../../scrapers/types";
import {
  cleanText,
  inferCity,
  inferContractType,
  inferCountry,
  inferSeniority,
  parseBoardDate,
} from "../normalise";

const LIST_URL = "https://www.performingartsforum.ie/jobs/";

/**
 * Performing Arts Forum (formerly Theatre Forum) — Irish theatre and dance.
 *
 * Cards carry everything in one anchor: a "Closing 10 Nov 2026" chip, the title,
 * "for <employer>" and a location line.
 */
export const pafAdapter: JobBoardAdapter = {
  key: "paf_jobs",
  label: "Performing Arts Forum Jobs",
  transport: "html",
  focus: "arts",
  notes: "Expects a.card.bg-job cards with .card-title, .author and .pretitle.date.",

  fetch(ctx) {
    return fetchDocument(LIST_URL, ctx);
  },

  parse(body) {
    const $ = cheerio.load(body);
    const found = new Map<string, ScrapedJob>();

    $('a[href*="/job/"]').each((_, element) => {
      const $card = $(element);
      const title = cleanText($card.find(".card-title").first().text());
      const href = $card.attr("href");
      if (!title || !href) return;

      let url: string;
      try {
        url = new URL(href, LIST_URL).toString();
      } catch {
        return;
      }
      if (found.has(url)) return;

      const employer = cleanText($card.find(".author").first().text()).replace(/^for\s+/i, "");
      const closing = cleanText($card.find(".pretitle.date").first().text()).replace(
        /^closing\s*/i,
        "",
      );
      const location = cleanText($card.find(".location").first().text());
      const category = cleanText($card.find(".pretitle.category").first().text());

      found.set(url, {
        title,
        url,
        employer: employer || undefined,
        country: inferCountry(`${location} ${title}`, "IE"),
        city: inferCity(location),
        remote: /\bremote\b/i.test(location),
        expiresAt: parseBoardDate(closing),
        categoryHint: category || undefined,
        contractType: inferContractType(`${title} ${category}`),
        seniority: inferSeniority(title),
      });
    });

    return [...found.values()];
  },
};
