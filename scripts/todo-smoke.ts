/**
 * Smoke test: the To do tab. Tasks and notes are kept, a reminder becomes one
 * notification when it falls due (and again only after it is moved), done or
 * archived items stay quiet, the scratch pad survives a restart, and none of it syncs.
 *
 *   npm run smoke:todo
 */
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "ts-todo-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = dir;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(dir, "docs");

const { closeDb, getDb } = await import("../src/server/db");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { notifications } = await import("../src/server/db/schema");
const { SYNCED_TABLES } = await import("../src/server/sync/triggers");
const { isSyncedSetting } = await import("../src/server/sync/engine");
const { addTodo, dueTodoCount, getScratch, listTodo, saveScratch, SCRATCH_KEY, sweepTodoReminders, updateTodo } =
  await import("../src/server/todo/service");

let failures = 0;
const check = (label: string, ok: boolean) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
  if (!ok) failures++;
};
const todoNotes = () => getDb().select().from(notifications).all().filter((n) => n.entityType === "todo");

ensureDataDirs();
getDb();
const now = new Date("2026-12-21T12:00:00");
const hour = 3_600_000;

const later = addTodo({ kind: "task", title: "Later task", remindAt: new Date(now.getTime() + hour) });
const soon = addTodo({ kind: "task", title: "Due task", remindAt: new Date(now.getTime() - hour) });
const plain = addTodo({ kind: "task", title: "No reminder" });
const doneOne = addTodo({ kind: "task", title: "Finished", remindAt: new Date(now.getTime() - hour) });
const note = addTodo({ kind: "note", title: "A note", body: "Some text", remindAt: new Date(now.getTime() - hour) });
updateTodo(doneOne, { doneAt: now });

check("a note never carries a reminder", listTodo().notes[0]?.remindAt === null);
check("open tasks: dated first (soonest), then undated", listTodo().open.map((i) => i.id).join() === [soon, later, plain].join());
check("done tasks are listed apart", listTodo().done.map((i) => i.id).join() === doneOne);
check("only due, open reminders count", dueTodoCount(now) === 1);

check("sweep raises one reminder (not later, plain, done or note)", sweepTodoReminders(now).created === 1);
check("it is an ordinary notification pointing at /todo", todoNotes().length === 1 && todoNotes()[0].url === "/todo" && todoNotes()[0].title === "Reminder: Due task");
check("a second sweep raises nothing", sweepTodoReminders(now).created === 0 && todoNotes().length === 1);

check("it fires once the later time arrives", sweepTodoReminders(new Date(now.getTime() + 2 * hour)).created === 1);

updateTodo(soon, { remindAt: new Date(now.getTime() + 5 * hour), remindedAt: null });
check("a moved reminder waits, then fires again", sweepTodoReminders(now).created === 0 && sweepTodoReminders(new Date(now.getTime() + 6 * hour)).created === 1);

updateTodo(plain, { remindAt: new Date(now.getTime() - hour), archived: true });
check("an archived task stays quiet", sweepTodoReminders(new Date(now.getTime() + 9 * hour)).created === 0);

updateTodo(note, { archived: true });
check("archived notes move to their own list", listTodo().notes.length === 0 && listTodo().archivedNotes.length === 1);

saveScratch("remember the stamps");
closeDb();
getDb();
check("scratch pad survives a restart", getScratch() === "remember the stamps");
check("tasks survive a restart", listTodo().open.length === 2);
check("nothing from To do syncs between computers", !(SYNCED_TABLES as readonly string[]).includes("todo_items") && !isSyncedSetting(SCRATCH_KEY));

closeDb();
if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nall todo checks passed");
