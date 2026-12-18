import { RefreshCw } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { cn } from "@/lib/utils";
import { refreshJobsAction, saveJobSettingsAction } from "@/server/actions";
import { resolveCategories } from "@/server/jobs/categories";
import { jobBoardHealth, jobStats } from "@/server/queries";
import { getSettings } from "@/server/settings";

const LOCATIONS = [
  { code: "IE", label: "Ireland" },
  { code: "GB", label: "UK" },
  { code: "DE", label: "Germany" },
  { code: "GE", label: "Georgia (country)" },
];

const SCORE_BANDS = [30, 40, 50, 60, 70];

const inputClass =
  "block w-full rounded-md border border-line bg-surface px-2 py-1.5 text-[13px] text-ink focus:border-line-strong focus:outline-none";

/**
 * Settings → Job search.
 *
 * Categories render from the built-in defaults with stored overrides applied;
 * saving writes overrides only, so term improvements still reach an existing
 * install.
 */
export function JobSearchSection() {
  const settings = getSettings();
  const categories = resolveCategories(settings["jobs.categories"]);

  const enabledLocations = new Set(
    (settings["jobs.locations"] ?? "IE,GB,DE,GE")
      .split(",")
      .map((value) => value.trim().toUpperCase()),
  );
  const includeRemote = settings["jobs.include_remote"] !== "false";
  const minScore = Number(settings["jobs.min_score"] ?? 40);
  const digest = settings["jobs.digest"] ?? "daily";
  const jobsEnabled = settings["jobs.enabled"] !== "false";

  const stats = jobStats(minScore);
  const boards = jobBoardHealth();

  return (
    <section className="card p-5 lg:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">Job search</h2>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
            {stats.total} postings tracked · {stats.matched} at or above {minScore} · {stats.fresh} new
            this week. Matching is literal and local: no model calls, no per-job cost.
          </p>
        </div>
        <form action={refreshJobsAction}>
          <button
            type="submit"
            className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          >
            <RefreshCw className="size-3.5" /> Check boards
          </button>
        </form>
      </div>

      <form action={saveJobSettingsAction} className="mt-5 space-y-5">
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              Locations
            </p>
            <div className="mt-2 space-y-1.5">
              {LOCATIONS.map((location) => (
                <label key={location.code} className="flex items-center gap-2 text-[13px] text-ink">
                  <input
                    type="checkbox"
                    name={`loc_${location.code}`}
                    defaultChecked={enabledLocations.has(location.code)}
                    className="size-3.5 accent-[var(--color-accent)]"
                  />
                  {location.label}
                </label>
              ))}
              <label className="flex items-center gap-2 text-[13px] text-ink">
                <input
                  type="checkbox"
                  name="include_remote"
                  defaultChecked={includeRemote}
                  className="size-3.5 accent-[var(--color-accent)]"
                />
                Include remote roles
              </label>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="min_score"
                className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint"
              >
                Minimum match score
              </label>
              <select
                id="min_score"
                name="min_score"
                defaultValue={String(minScore)}
                className={cn(inputClass, "mt-1.5")}
              >
                {SCORE_BANDS.map((band) => (
                  <option key={band} value={band}>
                    {band} or higher
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="digest"
                className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint"
              >
                New role alerts
              </label>
              <select
                id="digest"
                name="digest"
                defaultValue={digest}
                className={cn(inputClass, "mt-1.5")}
              >
                <option value="daily">Once a day</option>
                <option value="off">Off</option>
              </select>
            </div>

            <label className="flex items-center gap-2 pt-1 text-[13px] text-ink">
              <input
                type="checkbox"
                name="jobs_enabled"
                defaultChecked={jobsEnabled}
                className="size-3.5 accent-[var(--color-accent)]"
              />
              Keep checking boards automatically
            </label>
          </div>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
            Job kinds
          </p>
          <p className="mt-1 text-[12px] text-ink-faint">
            Edit the comma-separated keywords to widen or narrow a category. German and Georgian
            terms stay alongside.
          </p>
          <ul className="mt-3 space-y-2.5">
            {categories.map((category) => (
              <li key={category.id} className="rounded-md border border-line bg-surface-muted p-3">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    name={`cat_${category.id}`}
                    defaultChecked={category.enabled}
                    className="mt-0.5 size-3.5 accent-[var(--color-accent)]"
                  />
                  <span>
                    <span className="block text-[13px] font-medium text-ink">{category.label}</span>
                    <span className="block text-[11.5px] leading-relaxed text-ink-faint">
                      {category.description}
                    </span>
                  </span>
                </label>
                <input
                  type="text"
                  name={`kw_${category.id}`}
                  defaultValue={category.terms.en.join(", ")}
                  aria-label={`${category.label} keywords`}
                  className={cn(inputClass, "mt-2 font-mono text-[11.5px]")}
                />
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label
            htmlFor="exclude_terms"
            className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint"
          >
            Never show roles whose title mentions
          </label>
          <textarea
            id="exclude_terms"
            name="exclude_terms"
            rows={3}
            defaultValue={settings["jobs.exclude_terms"] ?? ""}
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px] leading-relaxed")}
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Comma-separated. This is what stops “Director of Pricing” from matching “director”.
          </p>
        </div>

        <button
          type="submit"
          className="rounded-md bg-accent px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
        >
          Save and re-rank
        </button>
      </form>

      <div className="mt-6 border-t border-line pt-4">
        <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">Boards</h3>
        <ul className="mt-2 divide-y divide-line">
          {boards.map((board) => (
            <li key={board.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="flex items-center gap-2 text-[13px] text-ink">
                <span
                  aria-hidden
                  className={cn(
                    "size-1.5 rounded-full",
                    board.lastStatus === "error"
                      ? "bg-danger"
                      : board.lastStatus === "ok"
                        ? "bg-accent"
                        : "bg-line-strong",
                  )}
                />
                {board.name}
              </span>
              <span className="flex items-center gap-3 text-[11.5px] text-ink-faint">
                <span>{board.postings} live</span>
                <span>
                  {board.lastCheckedAt
                    ? fmtDate(board.lastCheckedAt, getFormatPrefs(settings), {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Europe/Dublin",
                      })
                    : "never checked"}
                </span>
                {board.lastError ? (
                  <span className="max-w-56 truncate text-danger" data-tip={board.lastError}>
                    {board.lastError}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}