"use client";

import { useState, useTransition } from "react";

import { buttonClass, inputClass } from "@/components/settings-ui";
import { checkApplicationAction, draftAnswerAction } from "@/server/actions";
import type { CheckResult, DraftResult } from "@/server/llm/drafting";
import type { AiDestination } from "@/server/llm/client";

/*
 * AI help on an application. These only render when a key has been added, and
 * nothing is sent until the person has read where it goes and pressed Send.
 */

function SendNote({ to, what }: { to: AiDestination; what: string }) {
  return (
    <p className="rounded-md border border-amber/25 bg-amber-soft px-2 py-1.5 text-[11.5px] leading-relaxed text-amber">
      This text will be sent to <strong>{to.label}</strong> ({to.host}, model {to.model}): {what}
    </p>
  );
}

const sendClass =
  "rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-accent-strong disabled:opacity-50";

/** Replaces what is in an answer box; the person still presses Save. */
function fill(textarea: HTMLTextAreaElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(textarea, text);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
  textarea.focus();
}

export function DraftHelp({
  to,
  applicationId,
  requirementId,
  answers,
}: {
  to: AiDestination;
  applicationId: string;
  requirementId: string;
  answers: Array<{ id: string; label: string; words: number }>;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [instructions, setInstructions] = useState("");
  const [result, setResult] = useState<DraftResult | null>(null);
  const [busy, start] = useTransition();

  const box = () =>
    document.querySelector<HTMLTextAreaElement>(`#requirement-${requirementId} textarea[name="answer"]`);

  const send = () =>
    start(async () => {
      setResult(null);
      try {
        setResult(
          await draftAnswerAction({
            destination: to.id,
            applicationId,
            requirementId,
            current: box()?.value ?? "",
            answerIds: picked,
            instructions,
          }),
        );
      } catch {
        setResult({ ok: false, error: "No reply. Is the app still running?" });
      }
    });

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tip="Draft or adapt this answer from your own words. You see where it goes first"
        className={`${buttonClass} mt-2`}
      >
        Draft with AI…
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2 border-t border-line pt-2">
      {answers.length > 0 ? (
        <fieldset>
          <legend className="text-[11.5px] text-ink-soft">Earlier text of yours to work from</legend>
          <div className="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
            {answers.map((answer) => (
              <label key={answer.id} className="flex items-center gap-2 text-[12px] text-ink">
                <input
                  type="checkbox"
                  checked={picked.includes(answer.id)}
                  onChange={(event) =>
                    setPicked(
                      event.target.checked ? [...picked, answer.id] : picked.filter((id) => id !== answer.id),
                    )
                  }
                />
                {answer.label} <span className="text-ink-faint">({answer.words} words)</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <input
        value={instructions}
        onChange={(event) => setInstructions(event.target.value)}
        placeholder="Anything to add? e.g. shorten it, or aim it at this funder"
        aria-label="Instructions for the draft"
        className={inputClass}
      />
      <SendNote
        to={to}
        what="this question, what is in the box above, the stored answers you ticked, your note, and the application's title and call details."
      />
      <div className="flex items-center gap-2">
        <button type="button" onClick={send} disabled={busy} className={sendClass}>
          {busy ? "Drafting…" : "Send and draft"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass}>
          Close
        </button>
      </div>

      <div role="status" aria-live="polite">
        {result && !result.ok ? <p className="text-[12px] text-danger">{result.error}</p> : null}
        {result?.ok ? (
          <div className="rounded-md border border-line bg-surface-muted p-2.5">
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{result.draft}</p>
            {result.notes.length > 0 ? (
              <ul className="mt-2 list-disc pl-4 text-[11.5px] text-ink-soft">
                {result.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            ) : null}
            <button
              type="button"
              className={`${buttonClass} mt-2`}
              data-tip="Puts the draft in the box, replacing what is there. Press Save to keep it"
              onClick={() => {
                const target = box();
                if (target) fill(target, result.draft);
              }}
            >
              Put in the box
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CheckHelp({ to, applicationId }: { to: AiDestination; applicationId: string }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [busy, start] = useTransition();

  const send = () =>
    start(async () => {
      setResult(null);
      try {
        setResult(await checkApplicationAction({ destination: to.id, applicationId }));
      } catch {
        setResult({ ok: false, error: "No reply. Is the app still running?" });
      }
    });

  return (
    <section className="card p-4">
      <h2 className="font-serif text-sm font-semibold text-ink">Check before sending</h2>
      <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
        Looks for missing requirements and problems in your saved answers. It changes nothing and
        submits nothing.
      </p>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-tip="You see where your answers go before anything is sent"
          className={`${buttonClass} mt-2`}
        >
          Check with AI…
        </button>
      ) : (
        <div className="mt-2 space-y-2">
          <SendNote
            to={to}
            what="every checklist item with your saved answers, the names of attached files, and the application's title and call details. Files themselves are not sent."
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={send} disabled={busy} className={sendClass}>
              {busy ? "Checking…" : "Send and check"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={buttonClass}>
              Close
            </button>
          </div>
          <div role="status" aria-live="polite">
            {result && !result.ok ? <p className="text-[12px] text-danger">{result.error}</p> : null}
            {result?.ok ? (
              <>
                <p className="text-[12.5px] leading-relaxed text-ink">{result.summary}</p>
                <ul className="mt-2 space-y-1.5">
                  {result.issues.map((issue, index) => (
                    <li key={index} className="text-[12px] leading-relaxed text-ink-soft">
                      <span className={issue.severity === "fix" ? "font-semibold text-danger" : "font-semibold text-amber"}>
                        {issue.severity === "fix" ? "Fix" : "Consider"}
                      </span>{" "}
                      <span className="text-ink">{issue.where}:</span> {issue.problem}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-ink-faint">
                  A model can miss things or be wrong. Check the call itself before you submit.
                </p>
              </>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
