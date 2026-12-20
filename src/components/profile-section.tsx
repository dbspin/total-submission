import Link from "next/link";

import { AutoSaveForm } from "@/components/auto-save-form";
import { Choice, ChoiceGroup, buttonClass } from "@/components/settings-ui";
import { saveProfileSettingsAction } from "@/server/actions";
import {
  FOCUS_AREAS,
  countryChoices,
  hiddenSections,
  loadProfile,
} from "@/server/profile";

/**
 * Settings → Your profile: the first-run setup's answers, editable. They decide
 * what Research and Focus show, whether the Jobs tab is there, which job
 * boards are read and whether Events shows.
 */
export function ProfileSection() {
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
          className={buttonClass}
          data-tip="The first-run questions again, with job roles and an import from Submittable or FilmFreeway"
        >
          Run setup again
        </Link>
      </div>

      <AutoSaveForm action={saveProfileSettingsAction} className="mt-5 space-y-5">
        <ChoiceGroup legend="What you make">
          {FOCUS_AREAS.map((area) => (
            <Choice key={area.id} name="focus" value={area.id} checked={profile.focus.includes(area.id)}>
              {area.label}
            </Choice>
          ))}
        </ChoiceGroup>

        <div>
          <ChoiceGroup legend="Looking for paid work?">
            {[
              { value: "yes", label: "Yes, show Jobs" },
              { value: "no", label: "No, hide Jobs" },
            ].map((option) => (
              <Choice
                key={option.value}
                type="radio"
                name="jobs"
                value={option.value}
                checked={(profile.wantsJobs ?? true) === (option.value === "yes")}
              >
                {option.label}
              </Choice>
            ))}
          </ChoiceGroup>
          <p className="mt-2 text-[11.5px] text-ink-faint">
            Which roles: <Link href="/settings#jobs" className="underline">Job search</Link>, below.
          </p>
        </div>

        <div>
          <ChoiceGroup legend="Where you apply">
            {countryChoices().map((country) => (
              <Choice
                key={country.code}
                name="countries"
                value={country.code}
                checked={profile.countries.includes(country.code)}
              >
                {country.label}
              </Choice>
            ))}
          </ChoiceGroup>
          <p className="mt-2 text-[11.5px] text-ink-faint">
            Somewhere else? Add it under{" "}
            <Link href="/settings#places" className="underline">
              My places
            </Link>
            .
          </p>
        </div>
      </AutoSaveForm>

      <p className="mt-4 border-t border-line pt-3 text-[12px] text-ink-faint">
        {hidden.length > 0 ? `Hidden now: ${hidden.join(", ")}.` : "Every section is showing."}
      </p>
    </section>
  );
}
