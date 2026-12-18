import { fetchJson } from "../../scrapers/http";
import type { JobBoardAdapter, ScrapedJob } from "../../scrapers/types";
import {
  cleanText,
  inferContractType,
  inferCountry,
  inferRemote,
  inferSeniority,
  stripHtml,
} from "../normalise";
import { looksEnglish } from "../relevance";

const ENDPOINT = "https://www.arbeitnow.com/api/job-board-api";

type ArbeitnowJob = {
  slug?: string;
  company_name?: string;
  title?: string;
  description?: string;
  remote?: boolean | string;
  url?: string;
  tags?: unknown;
  job_types?: unknown;
  location?: string;
  created_at?: number | string;
};

/** The API sometimes serialises list fields as Python-style strings. */
function asArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry));
  if (typeof value === "string") {
    return value
      .replace(/^\[|\]$/g, "")
      .split(",")
      .map((entry) => entry.trim().replace(/^['"]|['"]$/g, ""))
      .filter(Boolean);
  }
  return [];
}

/**
 * Arbeitnow — Berlin-based board with a public JSON API.
 *
 * Board config narrows it to Berlin and to English-language ads, because the raw
 * feed is Germany-wide and mostly German.
 */
export const arbeitnow: JobBoardAdapter = {
  key: "arbeitnow",
  label: "Arbeitnow",
  transport: "json",
  defaultConfig: { city: "Berlin", language: "en" },
  notes: "Public endpoint /api/job-board-api, filtered to Berlin + English by board config.",

  fetch(ctx) {
    return fetchJson(ENDPOINT, ctx);
  },

  parse(body, board) {
    let payload: { data?: ArbeitnowJob[] };
    try {
      payload = JSON.parse(body) as { data?: ArbeitnowJob[] };
    } catch {
      throw new Error("Arbeitnow returned something that is not JSON");
    }

    const cityFilter = (board.config.city ?? "").trim().toLowerCase();
    const englishOnly = (board.config.language ?? "").trim().toLowerCase() === "en";
    const jobs: ScrapedJob[] = [];

    for (const row of payload.data ?? []) {
      const title = cleanText(row.title);
      const url = cleanText(row.url);
      if (!title || !url) continue;

      const location = cleanText(row.location);
      const description = stripHtml(row.description ?? "");

      if (cityFilter && !location.toLowerCase().includes(cityFilter)) continue;
      if (englishOnly && !looksEnglish(title, description)) continue;

      const jobTypes = asArray(row.job_types).join(" ");
      const tags = asArray(row.tags).join(" ");
      const postedAt =
        row.created_at !== undefined && Number.isFinite(Number(row.created_at))
          ? new Date(Number(row.created_at) * 1000)
          : null;

      jobs.push({
        externalId: row.slug,
        title,
        employer: cleanText(row.company_name) || undefined,
        url,
        country: inferCountry(`${location} ${description.slice(0, 200)}`, "DE"),
        city: location || undefined,
        remote:
          row.remote === true ||
          String(row.remote).toLowerCase() === "true" ||
          inferRemote(location),
        description,
        contractType: inferContractType(`${jobTypes} ${tags}`),
        seniority: inferSeniority(title),
        currency: "EUR",
        postedAt,
      });
    }

    return jobs;
  },
};

export const arbeitnowAdapter = arbeitnow;
