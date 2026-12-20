import Link from "next/link";
import { fmtDate, fmtMoney, type FormatPrefs } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { RefreshCw, Star } from "lucide-react";

import { cn } from "@/lib/utils";
import { refreshJobsAction, toggleJobStarAction } from "@/server/actions";
import { resolveCategories } from "@/server/jobs/categories";
import { jobCityCounts, jobCountryFacets, jobStats, listJobs, searchJobs } from "@/server/queries";
import { AddPlaceShortcut } from "@/components/add-place-shortcut";
import { loadPlaces } from "@/server/places/store";
import { getSettings } from "@/server/settings";
import { countryLabel } from "@/lib/places";

export const dynamic = "force-dynamic";

const COUNTRY_LABELS: Record<string, string> = {
  IE: "Ireland",
  GB: "UK",
  DE: "Germany",
  GE: "Georgia",
  REMOTE: "Remote",
  OTHER: "Elsewhere",
};

const BUILT_IN_COUNTRIES = ["IE", "GB", "DE", "GE"];

/**
 * Place chips. Each carries the country it belongs to, so clicking Berlin also
 * narrows Germany — the two filters can never contradict each other.
 */
const BUILT_IN_PLACES: Array<{ city: string; label: string; country: string }> = [
  { city: "Dublin", label: "Dublin", country: "IE" },
  { city: "Berlin", label: "Berlin", country: "DE" },
  { city: "London", label: "London", country: "GB" },
  { city: "Tbilisi", label: "Tbilisi", country: "GE" },
];

function scoreTone(score: number): string {
  if (score >= 70) return "border-ink bg-accent text-ink";
  if (score >= 50) return "border-ink bg-sun text-ink";
  return "border-line bg-surface-muted text-ink-soft";
}

function shortDate(value: Date | null, fmt: FormatPrefs): string {
  if (!value) return "";
  return fmtDate(value, fmt, { day: "numeric", month: "short", timeZone: "Europe/Dublin" });
}

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    country?: string;
    city?: string;
    category?: string;
    all?: string;
    starred?: string;
    places?: string;
  }>;
}) {
  const fmt = getFormatPrefs();
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const country = params.country ?? "all";
  const city = params.city ?? "";
  const category = params.category ?? "all";
  const showAll = params.all === "1";
  const starredOnly = params.starred === "1";

  // Built-in countries and cities, then whatever the person added under My places.
  const myPlaces = loadPlaces().filter((place) => place.links.some((link) => link.kind === "jobs"));
  const PLACES = [
    ...BUILT_IN_PLACES,
    ...myPlaces.map((place) => ({ city: place.name, label: place.name, country: place.country })),
  ];
  const COUNTRY_ORDER = [
    ...BUILT_IN_COUNTRIES,
    ...new Set(myPlaces.map((place) => place.country).filter((code) => !BUILT_IN_COUNTRIES.includes(code))),
    "REMOTE",
  ];

  const settings = getSettings();
  const minScore = Number(settings["jobs.min_score"] ?? 40);
  const jobsEnabled = settings["jobs.enabled"] !== "false";

  const rows = q
    ? searchJobs(q)
    : listJobs({ country, city, category, minScore, allScores: showAll, starredOnly });

  const facets = jobCountryFacets({ category, minScore: showAll ? undefined : minScore });
  const places = jobCityCounts(PLACES.map((place) => place.city), minScore);
  const categories = resolveCategories(settings["jobs.categories"]);
  const stats = jobStats(minScore);

  const href = (next: {
    country?: string;
    city?: string | null;
    category?: string;
    all?: string | null;
    starred?: string | null;
  }) => {
    const search = new URLSearchParams();
    if (q) search.set("q", q);

    const nextCountry = next.country ?? country;
    if (nextCountry !== "all") search.set("country", nextCountry);

    const nextCity = next.city === undefined ? city : (next.city ?? "");
    if (nextCity) search.set("city", nextCity);

    const nextCategory = next.category ?? category;
    if (nextCategory !== "all") search.set("category", nextCategory);

    const nextAll = next.all === undefined ? (showAll ? "1" : null) : next.all;
    if (nextAll === "1") search.set("all", "1");

    const nextStarred = next.starred === undefined ? (starredOnly ? "1" : null) : next.starred;
    if (nextStarred === "1") search.set("starred", "1");

    const suffix = search.toString();
    return suffix ? `/jobs?${suffix}` : "/jobs";
  };

  const extraActive = [category !== "all", showAll, starredOnly].filter(Boolean).length;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="eyebrow" data-section="jobs" />
          <h1 className="font-serif text-3xl leading-tight text-ink">Jobs</h1>
          <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">Work worth applying for</p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            {stats.total} postings from six boards · {stats.matched} scoring {minScore}+ ·{" "}
            {stats.fresh} new this week
            {jobsEnabled ? "" : " · automatic checks are off"}.
          </p>
        </div>
        <form action={refreshJobsAction}>
          <button
            data-tip="Check all six job boards now (they're also checked every three hours)"
            type="submit"
            className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            <RefreshCw className="size-3.5" /> Check boards
          </button>
        </form>
      </header>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip href={href({ country: "all", city: null })} active={country === "all" && !city}>
            Everywhere
          </Chip>
          {COUNTRY_ORDER.map((code) => {
            const total = facets.find((facet) => facet.country === code)?.total ?? 0;
            if (total === 0) return null;
            return (
              <Chip
                key={code}
                href={href({ country: code, city: null })}
                active={country === code && !city}
              >
                {COUNTRY_LABELS[code] ?? countryLabel(code)} <span className="text-ink-faint">{total}</span>
              </Chip>
            );
          })}
          {places.some((place) => place.total > 0) ? <span className="mx-1 h-4 w-px bg-line" /> : null}
          {places.map((place) => {
            const meta = PLACES.find((entry) => entry.city === place.city);
            return (
              <Chip
                key={place.city}
                href={href({ city: place.city, country: meta?.country ?? country })}
                active={city === place.city}
              >
                {meta?.label ?? place.city} <span className="text-ink-faint">{place.total}</span>
              </Chip>
            );
          })}
          <AddPlaceShortcut tab="/jobs" kind="jobs" notice={params.places} />
        </div>

        <details className="group" open={extraActive > 0}>
          <summary
            data-tip="More ways to narrow the list"
            className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[12.5px] text-ink-soft hover:border-line-strong hover:text-ink"
          >
            Filters{extraActive > 0 ? ` · ${extraActive} on` : ""}
          </summary>
          <div className="mt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip href={href({ category: "all" })} active={category === "all"} subtle>
              Every kind
            </Chip>
            {categories.filter((entry) => entry.enabled).map((entry) => (
              <Chip
                key={entry.id}
                href={href({ category: entry.id })}
                active={category === entry.id}
                subtle
              >
                {entry.label.split(" ")[0]}
              </Chip>
            ))}
            <span className="mx-1 h-4 w-px bg-line" />
            <Chip href={href({ all: showAll ? null : "1" })} active={showAll} subtle>
              Every posting
            </Chip>
            <Chip href={href({ starred: starredOnly ? null : "1" })} active={starredOnly} subtle>
              Starred
            </Chip>
          </div>
          </div>
        </details>
      </div>

      {rows.length === 0 ? (
        <div className="card px-6 py-14 text-center">
          <p className="font-serif text-lg text-ink">
            {q
              ? `Nothing matches “${q}”.`
              : showAll
                ? "No postings stored for this view."
                : "No postings in your categories right now."}
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            {q ? "Try a role, an employer or a city." : null}
            {!q && !showAll ? (
              <>
                Nothing on the boards matches the categories in Settings. Widen them there, or{" "}
                <Link href={href({ all: "1" })} className="underline hover:text-ink">
                  show every posting
                </Link>
                . Below-threshold rows stay hidden rather than padded with noise.
              </>
            ) : null}
            {!q && showAll ? "Run a board check, or clear the filters above." : null}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {rows.map((job) => (
            <li
              key={job.id}
              className="flex items-center gap-3 pr-3 transition-colors hover:bg-surface-muted"
            >
              <Link
                href={`/jobs/${job.id}`}
                className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3"
              >
                <span
                  className={cn(
                    "readout mt-0.5 grid w-10 shrink-0 place-items-center rounded-md border py-1 text-[12.5px]",
                    scoreTone(job.matchScore),
                  )}
                  data-tip={job.matchReasons.join(" · ")}
                >
                  {job.matchScore}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif text-sm font-semibold text-ink">
                    {job.title}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
                    {[job.employer, job.city ?? job.region, COUNTRY_LABELS[job.country] ?? countryLabel(job.country)]
                      .filter(Boolean)
                      .join(" · ")}
                    {job.remote ? " · remote" : ""}
                  </span>
                </span>

                <span className="hidden shrink-0 text-right text-[11.5px] text-ink-faint sm:block">
                  {job.salaryText ? (
                    <span className="block max-w-40 truncate" data-tip={job.salaryText}>
                      {job.salaryText}
                    </span>
                  ) : null}
                  <span className="block">
                    {job.expiresAt
                      ? `closes ${shortDate(job.expiresAt, fmt)}`
                      : job.postedAt
                        ? `posted ${shortDate(job.postedAt, fmt)}`
                        : ""}
                  </span>
                </span>
              </Link>

              <form action={toggleJobStarAction}>
                <input type="hidden" name="id" value={job.id} />
                <button
                  data-tip={job.starred ? "Unstar" : "Star: keep this role at hand"}
                  type="submit"
                  aria-label={job.starred ? `Unstar ${job.title}` : `Star ${job.title}`}
                  aria-pressed={job.starred}
                  className={cn(
                    "grid size-7 place-items-center rounded-md transition-colors",
                    job.starred
                      ? "text-amber hover:bg-amber-soft"
                      : "text-ink-faint hover:bg-surface-muted hover:text-ink",
                  )}
                >
                  <Star className={cn("size-3.5", job.starred && "fill-current")} />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Chip({
  href,
  active,
  subtle,
  children,
  "data-tip": tip,
}: {
  href: string;
  active: boolean;
  subtle?: boolean;
  children: React.ReactNode;
  "data-tip"?: string;
}) {
  return (
    <Link
      href={href}
      data-tip={tip}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex items-center gap-1.5 rounded-full border font-mono text-[12px] lowercase transition-colors",
        subtle ? "px-2.5 py-0.5" : "px-3 py-1",
        active
          ? "border-ink bg-ink text-paper"
          : "border-line-strong bg-surface text-ink-soft hover:border-ink hover:text-ink",
      )}
    >
      <span
        aria-hidden
        className={cn("led size-1.5", active ? "bg-accent shadow-[0_0_5px_var(--color-accent)]" : "bg-line")}
      />
      {children}
    </Link>
  );
}
