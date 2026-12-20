import * as cheerio from "cheerio";

import { dayKey, zonedDate } from "../dates";
import { absolute, clean } from "../extract";
import type { EventSourceAdapter, ScrapedEvent } from "../types";

type Fields = {
  title?: string;
  slug?: string;
  releaseDate?: string;
  mainLabel?: string;
  sessions?: Array<{ fields?: { startTime?: string } }>;
};

const DAY = 86_400_000;

/**
 * Yorck Kinogruppe, Berlin. The film listing is a Next.js page that carries
 * its data as JSON (`__NEXT_DATA__`): `films` (on now) and `comingSoon`, each
 * with a release date. Only releases from the last ten days onwards are kept,
 * so the row means "new at Yorck", not the whole back catalogue.
 *
 * Only the title, the release date, the genre label and the link are kept;
 * synopses and posters stay on the cinema's site.
 */
export const yorckAdapter: EventSourceAdapter = {
  key: "yorck_kinos",
  label: "Yorck Kinogruppe Berlin (new releases)",
  transport: "html",
  notes: "Reads the JSON the films page embeds; keeps new releases (last 10 days and ahead) as title, release date and link.",
  parse(body, ctx) {
    const $ = cheerio.load(body);
    const raw = $("script#__NEXT_DATA__").first().text();
    if (!raw) return [];
    let pageProps: { films?: Array<{ fields?: Fields }>; comingSoon?: Array<{ fields?: Fields }> } | undefined;
    try {
      pageProps = JSON.parse(raw)?.props?.pageProps;
    } catch {
      return [];
    }
    const entries = [...(pageProps?.films ?? []), ...(pageProps?.comingSoon ?? [])];
    const cutoff = ctx.now.getTime() - 10 * DAY;
    const seen = new Set<string>();
    const results: ScrapedEvent[] = [];

    for (const entry of entries) {
      const fields = entry.fields;
      const title = clean(fields?.title);
      const slug = clean(fields?.slug);
      const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(fields?.releaseDate ?? "");
      if (!title || !slug || !match || seen.has(slug)) continue;
      const release = zonedDate(ctx.timeZone, Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      if (release.getTime() < cutoff) continue;
      const url = absolute(`/en/films/${slug}`, ctx.url);
      if (!url) continue;
      seen.add(slug);

      const sessions = (fields?.sessions ?? [])
        .map((session) => new Date(session.fields?.startTime ?? ""))
        .filter((date) => !Number.isNaN(date.getTime()))
        .sort((a, b) => a.getTime() - b.getTime());
      const last = sessions[sessions.length - 1];

      results.push({
        title,
        url,
        venue: "Yorck Kinos, Berlin",
        categoryText: ["Film", clean(fields?.mainLabel)].filter(Boolean).join(" · "),
        startsAt: release,
        endsAt: last && dayKey(ctx.timeZone, last) > dayKey(ctx.timeZone, release) ? last : null,
        allDay: true,
        dateText: `Release ${match[3]}.${match[2]}.${match[1]}`,
      });
    }
    return results;
  },
};
