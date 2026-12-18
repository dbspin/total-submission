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

const LIST_URL = "https://www.artsjobs.org.uk/jobs";

/**
 * ArtsJobs (Arts Council England) — the UK's main cultural job board.
 *
 * Ten adverts per page and no working pager parameter, so each run captures the
 * latest ten; the six-hourly schedule accumulates coverage over time. Region and
 * art-form filters exist in the UI but their query names are unverified, so
 * filtering happens on our side rather than guessing parameters that could
 * silently return nothing.
 */
export const artsJobsAdapter: JobBoardAdapter = {
  key: "artsjobs",
  label: "ArtsJobs",
  transport: "html",
  focus: "arts",
  notes:
    "Expects article.job-listing-wrapper with .job__organisation-name and .job__job-closing-date.",

  fetch(ctx) {
    return fetchDocument(LIST_URL, ctx);
  },

  parse(body) {
    const $ = cheerio.load(body);
    const found = new Map<string, ScrapedJob>();

    $("article.job-listing-wrapper").each((_, element) => {
      const $article = $(element);
      const $link = $article.find("h2 a").first();
      const title = cleanText($link.text());
      const href = $link.attr("href") ?? $article.attr("about");
      if (!title || !href) return;

      let url: string;
      try {
        url = new URL(href, LIST_URL).toString();
      } catch {
        return;
      }
      if (found.has(url)) return;

      const employer = cleanText($article.find(".job__organisation-name").first().text());
      const location = cleanText($article.find('[class*="job__region"]').first().text());
      const salaryBand = cleanText($article.find(".job__job-salary-band").first().text());
      const closing = cleanText($article.find(".job__job-closing-date").first().text());
      const postedRaw = $article.find("time[datetime]").first().attr("datetime");
      const summary = cleanText($article.find(".job__body").first().text());
      const salary = parseSalary(salaryBand, "GBP");

      found.set(url, {
        title,
        url,
        employer: employer || undefined,
        country: inferCountry(`${location} ${employer}`, "GB"),
        region: location || undefined,
        city: inferCity(location),
        remote:
          /\bremote\b/i.test(location) ||
          $article.find('[class*="job__region-remote"]').length > 0,
        salaryText: salary.text,
        salaryMin: salary.min,
        salaryMax: salary.max,
        currency: salary.currency,
        expiresAt: parseBoardDate(closing),
        postedAt: parseBoardDate(postedRaw),
        description: summary || undefined,
        contractType: inferContractType(`${title} ${summary}`),
        seniority: inferSeniority(title),
      });
    });

    return [...found.values()];
  },
};
