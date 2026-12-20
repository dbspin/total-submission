import { and, asc, desc, eq, isNotNull, isNull, lte } from "drizzle-orm";

import { getDb } from "../db";
import { todoItems, type TodoItem, type TodoKind } from "../db/schema";
import { notify } from "../notify";
import { getSetting, setSetting } from "../settings";

export const SCRATCH_KEY = "todo.scratch";
/** The pad is for jotting, not storing: a hard ceiling keeps one paste from bloating settings. */
export const SCRATCH_MAX = 20_000;

export type TodoLists = {
  /** Open tasks: due or overdue first, then dated, then undated by age. */
  open: TodoItem[];
  done: TodoItem[];
  notes: TodoItem[];
  archivedNotes: TodoItem[];
};

export function listTodo(): TodoLists {
  const all = getDb().select().from(todoItems).orderBy(desc(todoItems.createdAt)).all();
  const tasks = all.filter((item) => item.kind === "task");
  const open = tasks
    .filter((item) => !item.doneAt && !item.archived)
    .sort((a, b) => {
      if (a.remindAt && b.remindAt) return a.remindAt.getTime() - b.remindAt.getTime();
      if (a.remindAt) return -1;
      if (b.remindAt) return 1;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });
  return {
    open,
    done: tasks.filter((item) => item.doneAt && !item.archived).slice(0, 30),
    notes: all.filter((item) => item.kind === "note" && !item.archived),
    archivedNotes: all.filter((item) => item.kind === "note" && item.archived),
  };
}

/** Reminders that are due and not yet done: what the header badge counts. */
export function dueTodoCount(now: Date = new Date()): number {
  return getDb()
    .select({ id: todoItems.id })
    .from(todoItems)
    .where(
      and(
        eq(todoItems.kind, "task"),
        eq(todoItems.archived, false),
        isNull(todoItems.doneAt),
        isNotNull(todoItems.remindAt),
        lte(todoItems.remindAt, now),
      ),
    )
    .all().length;
}

export function addTodo(input: {
  kind: TodoKind;
  title: string;
  body?: string;
  remindAt?: Date | null;
}): string {
  const id = crypto.randomUUID();
  getDb()
    .insert(todoItems)
    .values({
      id,
      kind: input.kind,
      title: input.title,
      body: input.body ?? "",
      remindAt: input.kind === "task" ? (input.remindAt ?? null) : null,
    })
    .run();
  return id;
}

export function updateTodo(
  id: string,
  patch: Partial<Pick<TodoItem, "title" | "body" | "remindAt" | "doneAt" | "archived" | "remindedAt">>,
): void {
  getDb()
    .update(todoItems)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(todoItems.id, id))
    .run();
}

export function deleteTodo(id: string): void {
  getDb().delete(todoItems).where(eq(todoItems.id, id)).run();
}

export function getScratch(): string {
  return getSetting(SCRATCH_KEY, "");
}

export function saveScratch(text: string): void {
  setSetting(SCRATCH_KEY, text.slice(0, SCRATCH_MAX));
}

/**
 * Turns each reminder that has fallen due into one ordinary notification (so
 * Notifications and the optional grouped Mac notification carry it), then marks
 * it reminded. Moving a reminder to a later time clears `remindedAt`, so it
 * fires again. No network, no AI.
 */
export function sweepTodoReminders(now: Date = new Date()): { created: number } {
  const due = getDb()
    .select()
    .from(todoItems)
    .where(
      and(
        eq(todoItems.kind, "task"),
        eq(todoItems.archived, false),
        isNull(todoItems.doneAt),
        isNull(todoItems.remindedAt),
        isNotNull(todoItems.remindAt),
        lte(todoItems.remindAt, now),
      ),
    )
    .orderBy(asc(todoItems.remindAt))
    .all();
  for (const item of due) {
    notify({
      kind: "info",
      title: `Reminder: ${item.title}`,
      body: item.body || undefined,
      url: "/todo",
      entityType: "todo",
      entityId: item.id,
    });
    getDb().update(todoItems).set({ remindedAt: now }).where(eq(todoItems.id, item.id)).run();
  }
  return { created: due.length };
}
