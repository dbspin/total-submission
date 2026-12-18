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
  parseSalary,
} from "../normalise";

const BASE = "https://www.jobs.ac.uk/search/";

/**
 * jobs.ac.uk — university posts, including film, media and creative writing.
 * Also lists Irish institutions, so it can contribute to the Ireland filter.
 */
export const jobsAcUkAdapter: JobBoardAdapter = {
  key: "jobs_ac_uk",
  label: "jobs.ac.uk",
  transport: "html",
  defaultConfig: { keywords: "film" },
  notes: "Expects .j-search-result__result blocks with a /job/ link. No working pager, so page 1 only.",

  fetch(ctx, config) {
    const keywords = (config.keywords ?? "film").trim() || "film";
    return fetchDocument(`${BASE}?keywords=${encodeURIComponent(keywords)}`, ctx);
  },

  fetchPage(ctx, page) {
    return fetchDocument(`${BASE}?keywords=film&page=${page}`, ctx);
  },

  parse(body) {
    const $ = cheerio.load(body);
    const found = new Map<string, ScrapedJob>();

    $('a[href^="/job/"]').each((_, element) => {
      const $link = $(element);
      const title = cleanText($link.text());
      const href = $link.attr("href");
      if (!title || !href) return;

      let url: string;
      try {
        url = new URL(href, BASE).toString();
      } catch {
        return;
      }
      if (found.has(url)) return;

      const $card = $link.closest('[class*="j-search-result__result"]');
      const scope = $card.length > 0 ? $card : $link.parent();
      const scopeText = cleanText(scope.text());

      const employer = cleanText(scope.find('[class*="j-search-result__employer"]').first().text());
      const department = cleanText(scope.find('[class*="j-search-result__department"]').first().text());

      const locationMatch = scopeText.match(/Location:\s*(.+?)(?:\s+Salary:|\s+Date Placed:|$)/i);
      const location = cleanText(locationMatch?.[1] ?? "");
      const salaryText = cleanText(scope.find('[class*="j-search-result__info"]').first().text()).replace(
        /^salary:\s*/i,
        "",
      );
      const closing = cleanText(scope.find('[class*="date--blue"]').first().text());
      const postedMatch = scopeText.match(/Date Placed:\s*(\d{1,2}\s+[A-Za-z]{3,9})/i);

      const salary = parseSalary(salaryText, "GBP");
      const postedAt = parseBoardDate(postedMatch?.[1]);

      found.set(url, {
        title,
        url,
        employer: employer || undefined,
        country: inferCountry(`${location} ${department}`, "GB"),
        region: location || undefined,
        city: inferCity(location),
        remote: /\bhybrid|remote\b/i.test(location),
        salaryText: salary.text,
        salaryMin: salary.min,
        salaryMax: salary.max,
        currency: salary.currency,
        expiresAt: parseBoardDate(closing),
        // A "posted" date in the future means the regex caught the wrong text.
        postedAt: postedAt && postedAt.getTime() <= Date.now() ? postedAt : null,
        description: [department, location].filter(Boolean).join(" · ") || undefined,
        contractType: inferContractType(scopeText),
        seniority: inferSeniority(title),
      });
    });

    return [...found.values()];
  },
};
