import { Archive, BellRing, RotateCcw, Trash2 } from "lucide-react";

import { AutoSaveForm } from "@/components/auto-save-form";
import { buttonClass, inputClass, labelClass, primaryButtonClass } from "@/components/settings-ui";
import { fmtDate } from "@/lib/locale";
import { cn } from "@/lib/utils";
import {
  addTodoAction,
  archiveTodoAction,
  deleteTodoAction,
  saveScratchAction,
  saveTodoAction,
  snoozeTodoAction,
  toggleTodoDoneAction,
} from "@/server/actions";
import { getFormatPrefs } from "@/server/format";
import { SCRATCH_MAX, dueTodoCount, getScratch, listTodo } from "@/server/todo/service";

export const dynamic = "force-dynamic";

/** "2026-12-21T09:00", the value a datetime-local box wants, in the Mac's own clock. */
function localInput(date: Date | null): string {
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const SNOOZES = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "Tomorrow" },
  { hours: 24 * 7, label: "Next week" },
] as const;

export default async function TodoPage() {
  const { open, done, notes, archivedNotes } = listTodo();
  const scratch = getScratch();
  const fmt = getFormatPrefs();
  const now = Date.now();
  const when = (date: Date) =>
    fmtDate(date, fmt, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const overdue = dueTodoCount();

  return (
    <div className="space-y-6">
      <header className="max-w-2xl">
        <p className="eyebrow" data-section="todo" />
        <h1 className="font-serif text-3xl leading-tight text-ink">Planning</h1>
        <p className="tagline mt-1 font-serif text-lg leading-snug text-ink">Jot it down, then forget it</p>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          {open.length === 0
            ? "Make a note, set a reminder, or keep a scratch pad. It all stays on this Mac."
            : `${open.length} to do${overdue ? `, ${overdue} due now` : ""}. Reminders arrive in Notifications when their time comes.`}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="card p-4" data-section="todo">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink">
              <span aria-hidden className="led bg-[var(--section-color)]" />
              To do and reminders
              <span className="readout ml-auto grid min-w-6 place-items-center rounded-sm bg-ink px-1 text-[11px] leading-5 text-paper">
                {open.length}
              </span>
            </h2>

            <form action={addTodoAction} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="kind" value="task" />
              <label className="min-w-[12rem] flex-1">
                <span className={labelClass}>New</span>
                <input
                  name="title"
                  required
                  maxLength={300}
                  placeholder="Email the gallery about the print run"
                  className={cn(inputClass, "mt-1")}
                />
              </label>
              <label>
                <span className={labelClass}>Remind me (optional)</span>
                <input
                  type="datetime-local"
                  name="remindAt"
                  data-tip="Leave empty for no reminder. At this time a notification arrives, and a Mac one if you turned those on."
                  className={cn(inputClass, "mt-1")}
                />
              </label>
              <button type="submit" className={primaryButtonClass}>
                Add
              </button>
            </form>

            {open.length === 0 ? (
              <p className="mt-4 text-[13px] text-ink-soft">Nothing waiting. Add the next small thing above.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {open.map((item) => {
                  const due = item.remindAt && item.remindAt.getTime() <= now;
                  return (
                    <li key={item.id} className="py-2.5">
                      <div className="flex items-start gap-2.5">
                        <form action={toggleTodoDoneAction}>
                          <input type="hidden" name="id" value={item.id} />
                          <input type="hidden" name="done" value="1" />
                          <button
                            type="submit"
                            aria-label={`Mark done: ${item.title}`}
                            data-tip="Tick off"
                            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm border border-ink bg-surface hover:bg-accent-soft"
                          />
                        </form>
                        <AutoSaveForm action={saveTodoAction} className="min-w-0 flex-1 space-y-1.5">
                          <input type="hidden" name="id" value={item.id} />
                          <input
                            name="title"
                            defaultValue={item.title}
                            data-server={item.title}
                            maxLength={300}
                            aria-label="Task"
                            className="block w-full bg-transparent text-[14px] text-ink focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="datetime-local"
                              name="remindAt"
                              defaultValue={localInput(item.remindAt)}
                              data-server={localInput(item.remindAt)}
                              aria-label="Reminder time"
                              data-tip="Change or clear the reminder"
                              className={cn(
                                "rounded-md border bg-surface px-2 py-0.5 font-mono text-[11.5px] focus:outline-none",
                                due ? "border-danger text-danger" : "border-line-strong text-ink-soft",
                              )}
                            />
                            {item.remindAt ? (
                              <span className={cn("text-[11.5px]", due ? "text-danger" : "text-ink-faint")}>
                                {due ? "Due " : ""}
                                {when(item.remindAt)}
                              </span>
                            ) : null}
                          </div>
                        </AutoSaveForm>
                      </div>
                      <div className="ml-[30px] mt-1.5 flex flex-wrap items-center gap-1.5">
                        {item.remindAt ? (
                          <>
                            <BellRing aria-hidden className="size-3 text-ink-faint" />
                            {SNOOZES.map((snooze) => (
                              <form key={snooze.hours} action={snoozeTodoAction}>
                                <input type="hidden" name="id" value={item.id} />
                                <input type="hidden" name="hours" value={snooze.hours} />
                                <button
                                  type="submit"
                                  data-tip={`Remind me again in ${snooze.label.toLowerCase()}`}
                                  className="rounded-full border border-line-strong bg-surface px-2 py-0.5 text-[11.5px] text-ink-soft hover:border-ink hover:text-ink"
                                >
                                  {snooze.label}
                                </button>
                              </form>
                            ))}
                          </>
                        ) : null}
                        <form action={deleteTodoAction} className="ml-auto">
                          <input type="hidden" name="id" value={item.id} />
                          <button
                            type="submit"
                            aria-label={`Delete: ${item.title}`}
                            data-tip="Delete this for good"
                            className="grid size-6 place-items-center rounded-md text-ink-faint hover:text-danger"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </form>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {done.length > 0 ? (
              <details className="mt-3 border-t border-line pt-2">
                <summary className="cursor-pointer text-[12.5px] text-ink-soft">Done ({done.length})</summary>
                <ul className="mt-2 space-y-1">
                  {done.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 text-[13px] text-ink-faint">
                      <span className="min-w-0 flex-1 truncate line-through">{item.title}</span>
                      <form action={toggleTodoDoneAction}>
                        <input type="hidden" name="id" value={item.id} />
                        <input type="hidden" name="done" value="0" />
                        <button type="submit" data-tip="Put it back on the list" className="flex items-center gap-1 text-[12px] underline">
                          <RotateCcw className="size-3" /> Restore
                        </button>
                      </form>
                      <form action={archiveTodoAction}>
                        <input type="hidden" name="id" value={item.id} />
                        <button type="submit" data-tip="Hide it from this list" className="text-[12px] underline">
                          Clear
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4" data-section="todo">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink">
              <span aria-hidden className="led bg-[var(--section-color)]" />
              Scratch pad
            </h2>
            <p className="mt-1 text-[12.5px] text-ink-soft">
              Anything half-formed: a phone number, a line to remember. It saves as you type.
            </p>
            <AutoSaveForm action={saveScratchAction} className="mt-2">
              <textarea
                name="scratch"
                defaultValue={scratch}
                data-server={scratch}
                maxLength={SCRATCH_MAX}
                rows={8}
                aria-label="Scratch pad"
                placeholder="Type anything here…"
                className={cn(inputClass, "resize-y font-mono leading-relaxed")}
              />
            </AutoSaveForm>
          </section>

          <section className="card p-4" data-section="todo">
            <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink">
              <span aria-hidden className="led bg-[var(--section-color)]" />
              Notes
              <span className="readout ml-auto grid min-w-6 place-items-center rounded-sm bg-ink px-1 text-[11px] leading-5 text-paper">
                {notes.length}
              </span>
            </h2>

            <form action={addTodoAction} className="mt-3 space-y-2">
              <input type="hidden" name="kind" value="note" />
              <input name="title" required maxLength={300} placeholder="Note title" aria-label="Note title" className={inputClass} />
              <textarea name="body" rows={2} placeholder="What do you want to remember?" aria-label="Note" className={inputClass} />
              <button type="submit" className={primaryButtonClass}>
                Add note
              </button>
            </form>

            {notes.length === 0 ? null : (
              <ul className="mt-3 space-y-3">
                {notes.map((note) => (
                  <li key={note.id} className="rounded-lg border border-line bg-surface-muted p-2.5">
                    <AutoSaveForm action={saveTodoAction} className="space-y-1.5">
                      <input type="hidden" name="id" value={note.id} />
                      <input
                        name="title"
                        defaultValue={note.title}
                        data-server={note.title}
                        maxLength={300}
                        aria-label="Note title"
                        className="block w-full bg-transparent font-serif text-[15px] text-ink focus:outline-none"
                      />
                      <textarea
                        name="body"
                        defaultValue={note.body}
                        data-server={note.body}
                        rows={Math.min(8, Math.max(2, note.body.split("\n").length))}
                        aria-label="Note text"
                        className="block w-full resize-y bg-transparent text-[13px] leading-relaxed text-ink-soft focus:outline-none"
                      />
                    </AutoSaveForm>
                    <div className="mt-1 flex items-center justify-between text-[11.5px] text-ink-faint">
                      <span>{when(note.updatedAt)}</span>
                      <form action={archiveTodoAction}>
                        <input type="hidden" name="id" value={note.id} />
                        <button type="submit" data-tip="Move it out of the way. You can restore it" className="flex items-center gap-1 underline">
                          <Archive className="size-3" /> Archive
                        </button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {archivedNotes.length > 0 ? (
              <details className="mt-3 border-t border-line pt-2">
                <summary className="cursor-pointer text-[12.5px] text-ink-soft">Archived notes ({archivedNotes.length})</summary>
                <ul className="mt-2 space-y-1">
                  {archivedNotes.map((note) => (
                    <li key={note.id} className="flex items-center gap-2 text-[13px] text-ink-soft">
                      <span className="min-w-0 flex-1 truncate">{note.title}</span>
                      <form action={archiveTodoAction}>
                        <input type="hidden" name="id" value={note.id} />
                        <input type="hidden" name="archived" value="0" />
                        <button type="submit" className="flex items-center gap-1 text-[12px] underline">
                          <RotateCcw className="size-3" /> Restore
                        </button>
                      </form>
                      <form action={deleteTodoAction}>
                        <input type="hidden" name="id" value={note.id} />
                        <button type="submit" data-tip="Delete this for good" className={cn(buttonClass, "h-6 px-1.5 text-[12px]")}>
                          Delete
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
