import * as cheerio from "cheerio";

import { fetchDocument } from "../../scrapers/http";
import type { JobBoardAdapter, ScrapedJob } from "../../scrapers/types";
import {
  cleanText,
  inferContractType,
  inferSeniority,
  parseBoardDate,
} from "../normalise";

const LIST_URL = "https://www.iftn.ie/jobs/";

/**
 * IFTN — Irish film and television jobs.
 *
 * Table layout from another era: each advert is a title link in one row, and
 * the following row carries "Employer  Deadline: November 14th, 2026".
 */
export const iftnAdapter: JobBoardAdapter = {
  key: "iftn_jobs",
  label: "IFTN Jobs",
  transport: "html",
  focus: "arts",
  notes: "Expects a title link containing /filmtvjob/ and a following row with 'Deadline:'.",

  fetch(ctx) {
    return fetchDocument(LIST_URL, ctx);
  },

  parse(body) {
    const $ = cheerio.load(body);
    const found = new Map<string, ScrapedJob>();

    $('a[href*="filmtvjob"]').each((_, element) => {
      const $link = $(element);
      const title = cleanText($link.text());
      const href = $link.attr("href");
      if (!title || !href) return;

      let url: string;
      try {
        url = new URL(href, LIST_URL).toString();
      } catch {
        return;
      }
      if (found.has(url)) return;

      const $row = $link.closest("tr");
      let info = cleanText($row.nextAll("tr").first().text());
      if (!/deadline/i.test(info)) info = cleanText($row.text());

      const [employerPart, deadlinePart] = info.split(/deadline:/i);
      const employer = cleanText(employerPart);

      found.set(url, {
        title,
        url,
        employer: employer || undefined,
        country: "IE",
        remote: /\bremote\b/i.test(info),
        expiresAt: parseBoardDate(deadlinePart),
        contractType: inferContractType(`${title} ${info}`),
        seniority: inferSeniority(title),
      });
    });

    return [...found.values()];
  },
};
