import Link from "next/link";

import { AiKeyEntry } from "@/components/ai-spend-section";
import { WelcomeWizard } from "@/components/welcome-wizard";
import { importChosenFilesAction, loadSampleDataAction } from "@/server/actions";
import {
  DEFAULT_JOB_CATEGORIES,
  resolveCategories,
} from "@/server/jobs/categories";
import {
  FOCUS_AREAS,
  JOB_BOARD_COUNTRIES,
  countryChoices,
  hiddenSections,
  loadProfile,
} from "@/server/profile";
import { aiKeyAdded } from "@/server/llm/client";
import { listStarterPacks } from "@/server/places/starter-packs";
import { getSetting } from "@/server/settings";

export const dynamic = "force-dynamic";

const PRIMARY =
  "rounded-md border border-ink bg-[var(--section-color)] px-4 py-2.5 text-sm font-semibold text-ink shadow-[var(--shadow-key)] transition-transform active:translate-y-0.5";
const SECONDARY =
  "rounded-md border border-line-strong bg-surface px-3 py-2 text-[13px] text-ink-soft transition-colors hover:border-ink hover:text-ink";

/**
 * First-run setup. Shown automatically on a new install (no projects or
 * applications yet), and any time from Settings → Your profile.
 */
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string; import?: string }>;
}) {
  const params = await searchParams;
  const profile = loadProfile();

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-section="focus">
      <header>
        <p className="eyebrow" data-section="focus">
          {params.step === "import" ? "Setup · 04" : "Setup"}
        </p>
        <h1 className="mt-2 font-serif text-3xl leading-tight text-ink">
          {params.step === "import"
            ? "Bring in what you've already sent"
            : "Make the app yours"}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-soft">
          {params.step === "import"
            ? "If you've sent work out through Submittable or FilmFreeway, bring that history in so your projects and their results are all in one place."
            : "Three quick questions decide what the app shows you: which calls, which jobs and which countries. You can change any answer later in Settings."}
        </p>
      </header>

      {params.step === "import" ? (
        <ImportStep message={params.import ?? null} />
      ) : (
        <WelcomeWizard
          countryOptions={countryChoices()}
          starterPacks={listStarterPacks().map(({ id, title, blurb }) => ({ id, title, blurb }))}
          initial={{
            focus: profile.focus,
            countries: profile.countries,
            wantsJobs: profile.wantsJobs,
            // Re-running setup keeps the roles already chosen; the first run
            // ticks them from the art forms instead.
            jobCategories:
              profile.completedAt && profile.wantsJobs
                ? resolveCategories(getSetting("jobs.categories", ""))
                    .filter((category) => category.enabled)
                    .map((category) => category.id)
                : null,
          }}
          jobCategories={DEFAULT_JOB_CATEGORIES.map(
            ({ id, label, description }) => ({ id, label, description }),
          )}
        />
      )}
    </div>
  );
}

function ImportStep({ message }: { message: string | null }) {
  const profile = loadProfile();
  const hidden = hiddenSections(profile);

  return (
    <div className="space-y-6">
      {message ? (
        <p className="rounded-lg border border-ink bg-mint-soft px-4 py-3 text-[13px] text-ink">
          {message}
        </p>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        <section className="card space-y-2 p-5">
          <h2 className="text-[15px] font-semibold text-ink">Submittable</h2>
          <ol className="list-decimal space-y-1 pl-4 text-[12.5px] leading-relaxed text-ink-soft">
            <li>Sign in on submittable.com and open My Submissions.</li>
            <li>Clear any filters, so every submission is listed.</li>
            <li>Press the Download icon. A .csv file is saved.</li>
            <li>Pick that file below.</li>
          </ol>
        </section>
        <section className="card space-y-2 p-5">
          <h2 className="text-[15px] font-semibold text-ink">FilmFreeway</h2>
          <p className="text-[12.5px] leading-relaxed text-ink-soft">
            FilmFreeway only lets festivals export, not filmmakers. If you keep
            your festival submissions in a spreadsheet, save it as .csv with
            Project, Festival and Status columns (Category, Date Submitted and
            Fee are read too) and pick it below.
          </p>
          <p className="text-[12px] text-ink-faint">
            No sheet yet? Settings → Import has &ldquo;Start a FilmFreeway
            sheet&rdquo; with the right columns.
          </p>
        </section>
      </div>

      <form
        action={importChosenFilesAction}
        className="card flex flex-wrap items-center gap-3 p-5"
      >
        <input type="hidden" name="return_to" value="welcome" />
        <input
          type="file"
          name="files"
          multiple
          required
          accept=".csv,.tsv,.txt,.json,.html,.htm,text/csv,application/json,text/html"
          aria-label="Files to import"
          className="min-w-0 flex-1 text-[12.5px] text-ink-soft file:mr-2 file:rounded-md file:border file:border-ink file:bg-surface file:px-2.5 file:py-1.5 file:text-[12.5px] file:text-ink"
        />
        <button
          type="submit"
          className={SECONDARY}
          data-tip="Reads the files you picked. Anything already in the app is skipped"
        >
          Import
        </button>
      </form>

      <form action={loadSampleDataAction} className="card flex flex-wrap items-center gap-3 p-5">
        <input type="hidden" name="return_to" value="welcome" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">Just looking around?</h2>
          <p className="text-[12.5px] leading-relaxed text-ink-soft">
            Load made-up sample data (Example Films and friends) to see the app populated. It stays
            on this Mac and one click removes it.
          </p>
        </div>
        <button type="submit" className={SECONDARY} data-tip="Adds sample items you can clear again">
          Load sample data
        </button>
      </form>

      {aiKeyAdded() ? null : <AiKeyEntry returnTo="welcome" />}

      <section className="card space-y-2 p-5">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
          What you&rsquo;ll see
        </h2>
        <ul className="space-y-1 text-[13px] text-ink-soft">
          <li>
            <span className="text-ink">Research and Focus:</span>{" "}
            {profile.focus.length === 0
              ? "calls in every art form"
              : `calls for ${FOCUS_AREAS.filter((area) =>
                  profile.focus.includes(area.id),
                )
                  .map((area) => area.label.toLowerCase())
                  .join(", ")}`}
            {profile.countries.length === 0
              ? ", from every country."
              : `, from ${countryChoices().filter((country) =>
                  profile.countries.includes(country.code),
                )
                  .map((country) => country.label)
                  .join(", ")}.`}
          </li>
          <li>
            <span className="text-ink">Jobs:</span>{" "}
            {hidden.includes("jobs")
              ? "hidden, and the boards aren't checked."
              : profile.countries.some((code) =>
                    JOB_BOARD_COUNTRIES.includes(code),
                  )
                ? `boards in ${profile.countries
                    .filter((code) => JOB_BOARD_COUNTRIES.includes(code))
                    .map(
                      (code) =>
                        countryChoices().find(
                          (country) => country.code === code,
                        )?.label ?? code,
                    )
                    .join(", ")}, for the roles you ticked.`
                : "every board, for the roles you ticked."}
          </li>
          <li>
            <span className="text-ink">Events:</span>{" "}
            {hidden.includes("events")
              ? "hidden (it covers Dublin, Berlin and any city you add under My places)."
              : "Dublin and Berlin listings."}
          </li>
        </ul>
        <p className="text-[12px] text-ink-faint">
          Research has a &ldquo;Show everything&rdquo; switch, and search always
          looks everywhere.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <Link href="/welcome" className={SECONDARY}>
          Back to the questions
        </Link>
        <Link href="/focus" className={PRIMARY}>
          Done, take me to Focus
        </Link>
      </div>
    </div>
  );
}
