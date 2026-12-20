"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";
import {
  FOCUS_AREAS,
  jobCategoriesFor,
} from "@/lib/profile-options";
import { saveProfileAction, skipSetupAction } from "@/server/actions";

type JobCategoryOption = { id: string; label: string; description: string };

const STEPS = ["What you make", "Paid work", "Where you apply"] as const;

const PRIMARY =
  "rounded-md border border-ink bg-[var(--section-color)] px-4 py-2.5 text-sm font-semibold text-ink shadow-[var(--shadow-key)] transition-transform active:translate-y-0.5 disabled:opacity-50";
const SECONDARY =
  "rounded-md border border-line-strong bg-surface px-3 py-2 text-[13px] text-ink-soft transition-colors hover:border-ink hover:text-ink";

/**
 * The first three steps of the first-run setup, one question at a time. All
 * inputs stay mounted so one form posts every answer; the fourth step
 * (imports) is a page of its own because it uploads files.
 */
export function WelcomeWizard({
  initial,
  jobCategories,
  countryOptions,
  starterPacks,
}: {
  starterPacks: Array<{ id: string; title: string; blurb: string }>;
  countryOptions: Array<{ code: string; label: string; note: string }>;
  initial: {
    focus: string[];
    countries: string[];
    wantsJobs: boolean | null;
    jobCategories: string[] | null;
  };
  jobCategories: JobCategoryOption[];
}) {
  const [step, setStep] = useState(0);
  const [focus, setFocus] = useState<string[]>(initial.focus);
  const [jobs, setJobs] = useState<"yes" | "no" | "">(
    initial.wantsJobs === null ? "" : initial.wantsJobs ? "yes" : "no",
  );
  const [categories, setCategories] = useState<string[]>(
    initial.jobCategories ?? jobCategoriesFor(initial.focus),
  );
  // Until the person ticks a category themselves, the list follows their art forms.
  const [categoriesTouched, setCategoriesTouched] = useState(
    initial.jobCategories !== null,
  );
  const [countries, setCountries] = useState<string[]>(initial.countries);
  const [packs, setPacks] = useState<string[]>([]);

  const toggle = (list: string[], value: string) =>
    list.includes(value)
      ? list.filter((item) => item !== value)
      : [...list, value];

  const toggleFocus = (id: string) => {
    const next = toggle(focus, id);
    setFocus(next);
    if (!categoriesTouched) setCategories(jobCategoriesFor(next));
  };

  return (
    <form action={saveProfileAction} className="space-y-6">
      <ol className="flex flex-wrap gap-1.5" aria-label="Setup steps">
        {[...STEPS, "Bring in past work"].map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[11px] lowercase tracking-wide",
              index === step
                ? "border-ink bg-ink text-paper"
                : index < step
                  ? "border-ink bg-surface text-ink"
                  : "border-line bg-paper-deep text-ink-faint",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "led",
                index <= step ? "bg-[var(--section-color)]" : "bg-line",
              )}
            />
            {String(index + 1).padStart(2, "0")} {label}
          </li>
        ))}
      </ol>

      {/* 01 · art forms */}
      <section hidden={step !== 0} className="card space-y-4 p-6">
        <div>
          <h2 className="font-serif text-2xl text-ink">What do you make?</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Pick as many as fit. Research and Focus only show calls for these.
            Leave them all off to see everything.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {FOCUS_AREAS.map((area) => {
            const on = focus.includes(area.id);
            return (
              <label
                key={area.id}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 transition-[transform,box-shadow]",
                  on
                    ? "translate-y-px border-ink bg-accent-soft"
                    : "border-line-strong bg-surface shadow-[0_2px_0_0_var(--color-line-strong)] hover:border-ink",
                )}
              >
                <input
                  type="checkbox"
                  name="focus"
                  value={area.id}
                  checked={on}
                  onChange={() => toggleFocus(area.id)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "led mt-1.5",
                    on
                      ? "bg-accent shadow-[0_0_6px_1px_var(--color-accent)]"
                      : "bg-line",
                  )}
                />
                <span>
                  <span className="block text-[15px] font-semibold text-ink">
                    {area.label}
                  </span>
                  <span className="block text-[12.5px] text-ink-soft">
                    {area.blurb}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      {/* 02 · jobs */}
      <section hidden={step !== 1} className="card space-y-4 p-6">
        <div>
          <h2 className="font-serif text-2xl text-ink">
            Are you looking for paid work?
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            The Jobs tab checks arts and general job boards and scores each role
            against what you want. If you&rsquo;re not looking, it&rsquo;s
            hidden and the boards aren&rsquo;t checked.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "yes", label: "Yes, show me jobs" },
              { value: "no", label: "No, not right now" },
            ] as const
          ).map((option) => (
            <label
              key={option.value}
              className={cn(
                "cursor-pointer rounded-md border px-4 py-2.5 text-sm font-medium",
                jobs === option.value
                  ? "translate-y-px border-ink bg-sun text-ink"
                  : "border-line-strong bg-surface text-ink-soft shadow-[0_2px_0_0_var(--color-line-strong)] hover:border-ink",
              )}
            >
              <input
                type="radio"
                name="jobs"
                value={option.value}
                checked={jobs === option.value}
                onChange={() => setJobs(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>

        {jobs === "yes" ? (
          <fieldset className="space-y-2">
            <legend className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              What kind of roles? Ticked from what you make; change any.
            </legend>
            <input type="hidden" name="job_categories_shown" value="1" />
            <div className="grid gap-1.5 sm:grid-cols-2">
              {jobCategories.map((category) => (
                <label
                  key={category.id}
                  className="flex items-start gap-2 text-[13px] text-ink"
                >
                  <input
                    type="checkbox"
                    name="job_categories"
                    value={category.id}
                    checked={categories.includes(category.id)}
                    onChange={() => {
                      setCategoriesTouched(true);
                      setCategories(toggle(categories, category.id));
                    }}
                    className="mt-0.5 size-3.5 accent-[var(--color-accent)]"
                  />
                  <span>
                    {category.label}
                    <span className="block text-[11.5px] text-ink-faint">
                      {category.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
      </section>

      {/* 03 · countries */}
      <section hidden={step !== 2} className="card space-y-4 p-6">
        <div>
          <h2 className="font-serif text-2xl text-ink">
            Where will you be applying?
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            Funders, festivals and job boards from other countries are left out.
            Leave them all off to see everything.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {countryOptions.map((country) => {
            const on = countries.includes(country.code);
            return (
              <label
                key={country.code}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3",
                  on
                    ? "translate-y-px border-ink bg-mint-soft"
                    : "border-line-strong bg-surface shadow-[0_2px_0_0_var(--color-line-strong)] hover:border-ink",
                )}
              >
                <input
                  type="checkbox"
                  name="countries"
                  value={country.code}
                  checked={on}
                  onChange={() => setCountries(toggle(countries, country.code))}
                  className="sr-only"
                />
                <span className="readout mt-0.5 rounded-sm bg-night px-1.5 text-[12px] leading-5 text-sun">
                  {country.code === "GB" ? "UK" : country.code}
                </span>
                <span>
                  <span className="block text-[15px] font-semibold text-ink">
                    {country.label}
                  </span>
                  <span className="block text-[12.5px] text-ink-soft">
                    {country.note}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {starterPacks.length > 0 ? (
          <fieldset className="space-y-2 border-t border-line pt-4">
            <legend className="text-sm font-semibold text-ink">
              Add a starter pack? (optional)
            </legend>
            <p className="text-[12.5px] text-ink-soft">
              Ready-made funders, film bodies and job links for places the app
              doesn't cover out of the box. You can add or remove them later in
              Settings → My places.
            </p>
            {starterPacks.map((pack) => (
              <label key={pack.id} className="flex cursor-pointer items-start gap-3 text-[13px] text-ink-soft">
                <input
                  type="checkbox"
                  name="starter_packs"
                  value={pack.id}
                  checked={packs.includes(pack.id)}
                  onChange={() => setPacks(toggle(packs, pack.id))}
                  className="mt-1"
                />
                <span>
                  <span className="font-semibold text-ink">{pack.title}</span>
                  <span className="block">{pack.blurb}</span>
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        <p className="text-[12px] leading-relaxed text-ink-faint">
          Events (the calendar icon at the top) lists things on in Dublin and Berlin, and in any city
          you add. Your country isn't here? Finish setup, then add it under
          Settings → My places or import a pack someone shared.
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {step > 0 ? (
          <button
            type="button"
            className={SECONDARY}
            onClick={() => setStep(step - 1)}
          >
            Back
          </button>
        ) : null}
        {/* Separate keys: reusing one element would flip it to "submit" mid-click and post the form. */}
        {step < STEPS.length - 1 ? (
          <button
            key="next"
            type="button"
            className={PRIMARY}
            onClick={() => setStep(step + 1)}
            data-tip="Next question"
          >
            Next
          </button>
        ) : (
          <button
            key="save"
            type="submit"
            className={PRIMARY}
            data-tip="Saves your answers. You can change them later in Settings"
          >
            Save and continue
          </button>
        )}
        <button
          type="submit"
          formAction={skipSetupAction}
          formNoValidate
          className="ml-auto text-[12.5px] text-ink-faint underline-offset-2 hover:text-ink hover:underline"
          data-tip="Shows everything. Settings → Your profile has these questions any time"
        >
          Skip for now
        </button>
      </div>
    </form>
  );
}
