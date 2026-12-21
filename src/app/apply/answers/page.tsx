import Link from "next/link";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";

import { CopyButton } from "@/components/copy-button";
import { FilePanel } from "@/components/file-panel";
import { AnswerField } from "@/components/answer-field";
import { cn } from "@/lib/utils";
import { deleteAnswerAction, saveAnswerAction } from "@/server/actions";
import { ANSWER_VARIANTS, LANGUAGES, listAnswers } from "@/server/applications/answers";
import { BANK_OWNER_ID, listFiles } from "@/server/projects/service";

export const dynamic = "force-dynamic";

const fieldClass =
  "w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[13px] text-ink placeholder:text-ink-faint focus:border-line-strong focus:outline-none";

export default function AnswerBankPage() {
  const answers = listAnswers();
  const documents = listFiles("bank", BANK_OWNER_ID);
  const grouped = ANSWER_VARIANTS.map((variant) => ({
    ...variant,
    entries: answers.filter((answer) => answer.variant === variant.value),
  })).filter((group) => group.entries.length > 0);

  return (
    <div className="space-y-6">
      <Link
        href="/apply"
        className="inline-flex items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Apply
      </Link>

      <header className="max-w-2xl">
        <p className="eyebrow" data-section="apply">Answer bank</p>
        <h1 className="mt-2 font-serif text-3xl leading-tight text-ink">
          The words you keep reusing
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Bios, synopses and statements at the lengths funders actually ask for. Keep a 100-word and a
          300-word version of the same text, then drop the right one into any checklist field. Documents
          such as your CV live here too, ready to add to any application.
        </p>
      </header>

      <FilePanel
        ownerType="bank"
        ownerId={BANK_OWNER_ID}
        files={documents}
        heading="Documents"
        defaultKind="cv"
        emptyText="No documents yet. Add your CV, portfolio or anything else you send more than once."
      />

      <section className="card p-4">
        <h2 className="flex items-center gap-1.5 font-serif text-sm font-semibold text-ink">
          <Plus className="size-3.5" /> New answer
        </h2>
        <form action={saveAnswerAction} className="mt-3 space-y-2">
          <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_7rem]">
            <input name="label" required placeholder="Label, e.g. Short bio" className={fieldClass} />
            <select name="variant" defaultValue="bio" aria-label="Kind" className={fieldClass}>
              {ANSWER_VARIANTS.map((variant) => (
                <option key={variant.value} value={variant.value}>
                  {variant.label}
                </option>
              ))}
            </select>
            <select name="language" defaultValue="en" aria-label="Language" className={fieldClass}>
              {LANGUAGES.map((language) => (
                <option key={language.value} value={language.value}>
                  {language.label}
                </option>
              ))}
            </select>
            <input name="wordLimit" type="number" min="0" placeholder="Words" className={fieldClass} />
          </div>
          <textarea
            name="body"
            rows={3}
            placeholder="The text itself"
            className={cn(fieldClass, "leading-relaxed")}
          />
          <button
            type="submit"
            className="rounded-md bg-accent px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-accent-strong"
          >
            Save
          </button>
        </form>
      </section>

      {grouped.length === 0 ? (
        <div className="card px-6 py-10 text-center">
          <p className="font-serif text-base text-ink">Nothing stored yet</p>
          <p className="mx-auto mt-2 max-w-sm text-[12.5px] leading-relaxed text-ink-soft">
            Add your standard bio and synopsis above. They will be offered inside every application
            checklist.
          </p>
        </div>
      ) : (
        grouped.map((group) => (
          <section key={group.value} className="space-y-2">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-faint">
              {group.label}
            </h2>
            <ul className="space-y-1.5">
              {group.entries.map((answer) => (
                <li key={answer.id} className="card">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-2 text-[13px] text-ink [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0 flex-1 truncate font-medium">{answer.label}</span>
                      <span className="shrink-0 text-[11px] text-ink-faint">
                        {answer.language === "ga" ? "Gaeilge · " : ""}
                        {answer.words}
                        {answer.wordLimit ? ` / ${answer.wordLimit}` : ""} words
                      </span>
                    </summary>
                    <div className="border-t border-line p-3.5">
                  <form action={saveAnswerAction} className="space-y-2">
                    <input type="hidden" name="id" value={answer.id} />
                    <div className="grid gap-2 md:grid-cols-[2fr_1fr_1fr_7rem]">
                      <input name="label" defaultValue={answer.label} className={fieldClass} />
                      <select
                        name="variant"
                        defaultValue={answer.variant}
                        aria-label="Kind"
                        className={fieldClass}
                      >
                        {ANSWER_VARIANTS.map((variant) => (
                          <option key={variant.value} value={variant.value}>
                            {variant.label}
                          </option>
                        ))}
                      </select>
                      <select
                        name="language"
                        defaultValue={answer.language}
                        aria-label="Language"
                        className={fieldClass}
                      >
                        {LANGUAGES.map((language) => (
                          <option key={language.value} value={language.value}>
                            {language.label}
                          </option>
                        ))}
                      </select>
                      <input
                        name="wordLimit"
                        type="number"
                        min="0"
                        defaultValue={answer.wordLimit ?? ""}
                        placeholder="Words"
                        className={fieldClass}
                      />
                    </div>
                    <AnswerField
                      name="body"
                      defaultValue={answer.bodyMd}
                      wordLimit={answer.wordLimit}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <CopyButton text={answer.bodyMd} />
                      <button
                        type="submit"
                        className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong"
                      >
                        Save
                      </button>
                      <span
                        className={cn(
                          "text-[11px]",
                          answer.wordLimit && answer.words > answer.wordLimit
                            ? "text-danger"
                            : "text-ink-faint",
                        )}
                      >
                        {answer.words} words stored
                      </span>
                    </div>
                  </form>
                  <form action={deleteAnswerAction} className="mt-1.5">
                    <input type="hidden" name="id" value={answer.id} />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 text-[11px] text-ink-faint transition-colors hover:text-danger"
                    >
                      <Trash2 className="size-3" /> Delete
                    </button>
                  </form>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}