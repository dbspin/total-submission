import { RefreshCw } from "lucide-react";

import { fmtDate } from "@/lib/locale";
import { getFormatPrefs } from "@/server/format";
import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, buttonClass, inputClass, labelClass } from "@/components/settings-ui";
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
    <section id="jobs" data-section="jobs" className="card scroll-mt-24 p-5 lg:col-span-2">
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
            className={buttonClass}
          >
            <RefreshCw className="size-3.5" /> Check boards
          </button>
        </form>
      </div>

      <AutoSaveForm action={saveJobSettingsAction} className="mt-5 space-y-5">
        <ChoiceGroup legend="Locations">
          {LOCATIONS.map((location) => (
            <Choice key={location.code} name={`loc_${location.code}`} checked={enabledLocations.has(location.code)}>
              {location.label}
            </Choice>
          ))}
          <Choice name="include_remote" checked={includeRemote}>
            Include remote roles
          </Choice>
        </ChoiceGroup>

        <ChoiceGroup legend="Minimum match score">
          {SCORE_BANDS.map((band) => (
            <Choice key={band} type="radio" name="min_score" value={String(band)} checked={minScore === band}>
              {band}
            </Choice>
          ))}
        </ChoiceGroup>

        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <ChoiceGroup legend="New role alerts">
            <Choice type="radio" name="digest" value="daily" checked={digest !== "off"}>
              Once a day
            </Choice>
            <Choice type="radio" name="digest" value="off" checked={digest === "off"}>
              Off
            </Choice>
          </ChoiceGroup>
          <Choice name="jobs_enabled" checked={jobsEnabled}>
            Keep checking boards automatically
          </Choice>
        </div>

        <div>
          <p className={labelClass}>Job kinds</p>
          <p className="mt-1 text-[12px] text-ink-faint">
            Edit the comma-separated keywords to widen or narrow a category. German and Georgian
            terms stay alongside.
          </p>
          <ul className="mt-3 space-y-2.5">
            {categories.map((category) => (
              <li key={category.id} className="rounded-md border border-line bg-surface-muted p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Choice name={`cat_${category.id}`} checked={category.enabled}>
                    <span className="font-medium">{category.label}</span>
                  </Choice>
                  <span className="text-[11.5px] leading-relaxed text-ink-faint">{category.description}</span>
                </div>
                <input
                  type="text"
                  name={`kw_${category.id}`}
                  defaultValue={category.terms.en.join(", ")}
                  data-server={category.terms.en.join(", ")}
                  aria-label={`${category.label} keywords`}
                  className={cn(inputClass, "mt-2.5 font-mono text-[11.5px]")}
                />
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label htmlFor="exclude_terms" className={labelClass}>
            Never show roles whose title mentions
          </label>
          <textarea
            id="exclude_terms"
            name="exclude_terms"
            rows={3}
            defaultValue={settings["jobs.exclude_terms"] ?? ""}
            data-server={settings["jobs.exclude_terms"] ?? ""}
            className={cn(inputClass, "mt-1.5 font-mono text-[11.5px] leading-relaxed")}
          />
          <p className="mt-1 text-[11.5px] text-ink-faint">
            Comma-separated. This is what stops “Director of Pricing” from matching “director”.
          </p>
        </div>
      </AutoSaveForm>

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