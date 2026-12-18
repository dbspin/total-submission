import * as cheerio from "cheerio";

import { fetchDocument } from "../../scrapers/http";
import type { JobBoardAdapter, ScrapedJob } from "../../scrapers/types";
import { cleanText, inferCity, parseBoardDate, parseGeorgianDate } from "../normalise";
import { looksArtsRelated } from "../relevance";

const LIST_URL = "https://jobs.ge/en/?lang=eng";

/**
 * jobs.ge — Georgia's main job board.
 *
 * Georgian-language table layout: title and "<i> - Tbilisi</i>" in one cell,
 * employer in a "view=client" link, and the last two cells are published and
 * deadline dates as "24 ნოემბერი".
 */
export const jobsGeAdapter: JobBoardAdapter = {
  key: "jobs_ge",
  label: "jobs.ge",
  transport: "html",
  defaultConfig: { focus: "arts" },
  notes:
    "Expects table rows linking to view=jobs&id=, with Georgian month names. Filtered to arts/lecturing by board config.",

  fetch(ctx) {
    return fetchDocument(LIST_URL, ctx);
  },

  parse(body, board) {
    const $ = cheerio.load(body);
    const found = new Map<string, ScrapedJob>();
    const artsOnly = (board.config.focus ?? "").toLowerCase() === "arts";

    $('a[href*="view=jobs&id="]').each((_, element) => {
      const $link = $(element);
      const title = cleanText($link.text());
      const href = $link.attr("href");
      if (!title || !href) return;

      // A general board carries every sector; keep only film/arts/teaching.
      if (artsOnly && !looksArtsRelated(title)) return;

      let url: string;
      try {
        url = new URL(href, "https://jobs.ge/").toString();
      } catch {
        return;
      }
      if (found.has(url)) return;

      const $row = $link.closest("tr");
      if ($row.length === 0) return;

      const location = cleanText($row.find("i").first().text()).replace(/^\s*[-–]\s*/, "");

      // The logo cell also links to the client but has no text; take the first
      // client link that actually contains a name.
      const employer =
        $row
          .find('a[href*="view=client"]')
          .toArray()
          .map((anchor) => cleanText($(anchor).text()))
          .find((text) => text.length > 0) ?? "";

      const $cells = $row.find("td");
      const deadlineText = $cells.length >= 2 ? $cells.eq($cells.length - 1).text() : "";
      const postedText = $cells.length >= 3 ? $cells.eq($cells.length - 2).text() : "";

      const externalId = new URL(url).searchParams.get("id") ?? undefined;

      found.set(url, {
        externalId,
        title,
        url,
        employer: employer || undefined,
        country: "GE",
        region: location || undefined,
        city: inferCity(location.replace(/რეგიონები/g, "")),
        remote: /დისტანციური|remote/i.test(location),
        // The English pages give "24 November"; the Georgian pages "24 ნოემბერი".
        expiresAt: parseBoardDate(deadlineText) ?? parseGeorgianDate(deadlineText),
        postedAt: parseBoardDate(postedText) ?? parseGeorgianDate(postedText),
        // Georgian titles are matched against Georgian keywords; the raw title
        // is kept as the description so search still finds it.
        description: `${title} ${location}`.trim(),
      });
    });

    return [...found.values()];
  },
};
