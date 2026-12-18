import Link from "next/link";

import { saveProfileAction } from "@/server/actions";
import {
  FOCUS_AREAS,
  countryChoices,
  hiddenSections,
  loadProfile,
} from "@/server/profile";

const labelClass =
  "text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint";

/**
 * Settings → Your profile: the first-run setup's answers, editable. They decide
 * what Research and Focus show, whether the Jobs tab is there, which job
 * boards are read and whether Events shows.
 */
export function ProfileSection({ params }: { params: { profile?: string } }) {
  const profile = loadProfile();
  const hidden = hiddenSections(profile);

  return (
    <section
      id="profile"
      className="card p-5 lg:col-span-2"
      data-section="focus"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-sm font-semibold text-ink">
            Your profile
          </h2>
          <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-soft">
            Decides what the app shows. Research and Focus only show calls for
            your art forms and countries (leave a group empty to see
            everything). Saying no to jobs hides the Jobs tab and stops checking
            the boards. Events shows when Ireland or Germany is ticked.
          </p>
        </div>
        <Link
          href="/welcome"
          className="flex h-8 items-center rounded-md border border-line bg-surface px-2.5 text-[13px] text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
          data-tip="The first-run questions again, with job roles and an import from Submittable or FilmFreeway"
        >
          Run setup again
        </Link>
      </div>

      {params.profile === "saved" ? (
        <p className="mt-3 rounded-lg border border-line bg-surface px-3 py-2 text-[12.5px] text-ink-soft">
          Saved.{" "}
          {hidden.length > 0
            ? `Hidden now: ${hidden.join(", ")}.`
            : "Every section is showing."}
        </p>
      ) : null}

      <form action={saveProfileAction} className="mt-5 space-y-5">
        <input type="hidden" name="from" value="settings" />
        <div className="grid gap-5 md:grid-cols-3">
          <fieldset>
            <legend className={labelClass}>What you make</legend>
            <div className="mt-2 space-y-1.5">
              {FOCUS_AREAS.map((area) => (
                <label
                  key={area.id}
                  className="flex items-center gap-2 text-[13px] text-ink"
                >
                  <input
                    type="checkbox"
                    name="focus"
                    value={area.id}
                    defaultChecked={profile.focus.includes(area.id)}
                    className="size-3.5 accent-[var(--color-accent)]"
                  />
                  {area.label}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className={labelClass}>Looking for paid work?</legend>
            <div className="mt-2 space-y-1.5">
              {(
                [
                  { value: "yes", label: "Yes, show Jobs" },
                  { value: "no", label: "No, hide Jobs" },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className="flex items-center gap-2 text-[13px] text-ink"
                >
                  <input
                    type="radio"
                    name="jobs"
                    value={option.value}
                    defaultChecked={
                      (profile.wantsJobs ?? true) === (option.value === "yes")
                    }
                    className="size-3.5 accent-[var(--color-accent)]"
                  />
                  {option.label}
                </label>
              ))}
              <p className="pt-1 text-[11.5px] text-ink-faint">
                Which roles: Job search, below.
              </p>
            </div>
          </fieldset>

          <fieldset>
            <legend className={labelClass}>Where you apply</legend>
            <div className="mt-2 space-y-1.5">
              {countryChoices().map((country) => (
                <label
                  key={country.code}
                  className="flex items-center gap-2 text-[13px] text-ink"
                >
                  <input
                    type="checkbox"
                    name="countries"
                    value={country.code}
                    defaultChecked={profile.countries.includes(country.code)}
                    className="size-3.5 accent-[var(--color-accent)]"
                  />
                  {country.label}
                </label>
              ))}
              <p className="pt-1 text-[11.5px] text-ink-faint">
                Somewhere else? Add it under{" "}
                <Link href="/settings#places" className="underline">
                  My places
                </Link>
                .
              </p>
            </div>
          </fieldset>
        </div>

        <button
          type="submit"
          className="rounded-md border border-ink bg-surface px-3 py-1.5 text-[13px] font-medium text-ink transition-transform active:translate-y-0.5"
        >
          Save profile
        </button>
      </form>
    </section>
  );
}
