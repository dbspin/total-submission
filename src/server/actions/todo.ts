"use server";

import { revalidatePath } from "next/cache";

import {
  addTodo,
  deleteTodo,
  saveScratch,
  sweepTodoReminders,
  updateTodo,
} from "../todo/service";

function refresh(): void {
  revalidatePath("/todo");
  revalidatePath("/notifications");
}

/** "2026-12-21T09:00" from a datetime-local box is the Mac's own clock; empty means no reminder. */
function parseWhen(raw: FormDataEntryValue | null): Date | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const when = new Date(text);
  return Number.isNaN(when.getTime()) ? null : when;
}

export async function addTodoAction(formData: FormData): Promise<void> {
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;
  const kind = formData.get("kind") === "note" ? "note" : "task";
  addTodo({
    kind,
    title: title.slice(0, 300),
    body: String(formData.get("body") ?? "").trim().slice(0, 20_000),
    remindAt: parseWhen(formData.get("remindAt")),
  });
  sweepTodoReminders();
  refresh();
}

/** Ticks a task off or back on. */
export async function toggleTodoDoneAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  updateTodo(id, { doneAt: formData.get("done") === "1" ? new Date() : null });
  refresh();
}

/** Edits a task or note in place: its text, and for a task its reminder time. */
export async function saveTodoAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!id || !title) return;
  const patch: Parameters<typeof updateTodo>[1] = {
    title: title.slice(0, 300),
    body: String(formData.get("body") ?? "").trim().slice(0, 20_000),
  };
  if (formData.has("remindAt")) {
    patch.remindAt = parseWhen(formData.get("remindAt"));
    // A new time means a new reminder.
    patch.remindedAt = null;
  }
  updateTodo(id, patch);
  sweepTodoReminders();
  refresh();
}

/** Moves a reminder later (the "snooze" buttons) and lets it fire again. */
export async function snoozeTodoAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const hours = Number(formData.get("hours") ?? 0);
  if (!id || !Number.isFinite(hours) || hours <= 0) return;
  updateTodo(id, { remindAt: new Date(Date.now() + hours * 3_600_000), remindedAt: null });
  refresh();
}

export async function archiveTodoAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  updateTodo(id, { archived: formData.get("archived") !== "0" });
  refresh();
}

export async function deleteTodoAction(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  deleteTodo(id);
  refresh();
}

/** The scratch pad saves as you type (AutoSaveForm). */
export async function saveScratchAction(formData: FormData): Promise<{ error?: string }> {
  saveScratch(String(formData.get("scratch") ?? ""));
  return {};
}
