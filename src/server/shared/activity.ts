import { getSqlite } from "../db";
import { getSetting, setSetting } from "../settings";
import { columnsOf, type Row } from "../sync/engine";
import { SYNCED_TABLES, type SyncedTable } from "../sync/triggers";

/**
 * The change log for shared projects and applications: who changed what, when.
 *
 * Nothing extra travels between people. Each computer works the log out for
 * itself: before a sync it compares the shared rows with how they looked when
 * last logged (those are this person's own edits), and after merging each
 * person's file it does the same again (those are that person's edits). The log
 * stays on this Mac, so it only reaches back to when you started or joined.
 */

const NOISE = new Set(["id", "created_at", "updated_at", "storage_path"]);
const MAX_VALUE = 2000;

export const KIND_WORDS: Record<SyncedTable, string> = {
  projects: "the project details",
  project_submissions: "the submission",
  applications: "the application",
  application_requirements: "the checklist item",
  research_notes: "the note",
  answer_bank: "the answer",
  files: "the attached file",
};

export type ActivityEntry = {
  id: string;
  spaceId: string;
  table: SyncedTable;
  rowId: string;
  label: string;
  context: string | null;
  action: string;
  member: string;
  mine: boolean;
  at: number;
  fields: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  note: string | null;
  restoredAt: number | null;
  canRestore: boolean;
};

type LogRow = {
  id: string;
  space_id: string;
  table_name: SyncedTable;
  row_id: string;
  label: string;
  context: string | null;
  action: string;
  member: string;
  mine: number;
  at: number;
  fields: string;
  before_json: string | null;
  after_json: string | null;
  note: string | null;
  restored_at: number | null;
};

function content(table: SyncedTable, row: Row): Record<string, unknown> {
  const columns = columnsOf(table);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(row).sort()) {
    if (columns.has(key) && !NOISE.has(key)) out[key] = row[key] ?? null;
  }
  return out;
}

function clip(value: unknown): unknown {
  return typeof value === "string" && value.length > MAX_VALUE ? value.slice(0, MAX_VALUE) : value;
}

/** What to call a row, and what it belongs to, for the list. */
export function describeRow(table: SyncedTable, row: Row): { label: string; context: string | null } {
  const sqlite = getSqlite();
  const text = (...keys: string[]): string => {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };
  const titleOf = (sql: string, id: unknown): string | null =>
    typeof id === "string" ? ((sqlite.prepare(sql).get(id) as { title: string } | undefined)?.title ?? null) : null;
  if (table === "application_requirements") {
    return { label: text("label") || KIND_WORDS[table], context: titleOf(`SELECT title FROM applications WHERE id = ?`, row.application_id) };
  }
  if (table === "project_submissions") {
    return { label: text("outlet") || KIND_WORDS[table], context: titleOf(`SELECT title FROM projects WHERE id = ?`, row.project_id) };
  }
  if (table === "research_notes") {
    return { label: text("title") || KIND_WORDS[table], context: titleOf(`SELECT title FROM projects WHERE id = ?`, row.project_id) };
  }
  if (table === "applications") {
    return { label: text("title") || KIND_WORDS[table], context: titleOf(`SELECT title FROM projects WHERE id = ?`, row.project_id) };
  }
  return { label: text("title", "label", "outlet", "key") || KIND_WORDS[table], context: null };
}

type Who = { member: string; mine: boolean };

function insert(
  spaceId: string,
  table: SyncedTable,
  rowId: string,
  who: Who,
  entry: {
    label: string;
    context: string | null;
    action: string;
    at: number;
    fields?: string[];
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    note?: string | null;
  },
): void {
  getSqlite()
    .prepare(
      `INSERT INTO activity_log (id, space_id, table_name, row_id, label, context, action, member, mine, at, fields, before_json, after_json, note)
       VALUES (@id, @space, @table, @row, @label, @context, @action, @member, @mine, @at, @fields, @before, @after, @note)`,
    )
    .run({
      id: crypto.randomUUID(),
      space: spaceId,
      table,
      row: rowId,
      label: entry.label,
      context: entry.context,
      action: entry.action,
      member: who.member,
      mine: who.mine ? 1 : 0,
      at: entry.at,
      fields: JSON.stringify(entry.fields ?? []),
      before: entry.before ? JSON.stringify(entry.before) : null,
      after: entry.after ? JSON.stringify(entry.after) : null,
      note: entry.note ?? null,
    });
}

/** A line in the log that is not about one row (started sharing, joined). */
export function logEvent(spaceId: string, action: "started" | "joined", name: string, who: Who): void {
  insert(spaceId, "projects", "", who, { label: name, context: null, action, at: Date.now() });
}

function writeLogged(spaceId: string, table: SyncedTable, rowId: string, row: Record<string, unknown>): void {
  getSqlite()
    .prepare(
      `INSERT INTO shared_logged (space_id, table_name, row_id, content) VALUES (?, ?, ?, ?)
       ON CONFLICT(space_id, table_name, row_id) DO UPDATE SET content = excluded.content`,
    )
    .run(spaceId, table, rowId, JSON.stringify(row));
}

/** The first pass: remember how everything looks, without calling any of it a change. */
export function baselineLog(spaceId: string, rows: Record<SyncedTable, Row[]>): void {
  getSqlite().transaction(() => {
    for (const table of SYNCED_TABLES) {
      for (const row of rows[table]) writeLogged(spaceId, table, String(row.id), content(table, row));
    }
  })();
  setSetting(`shared.logged.${spaceId}`, "1");
}

export function logIsStarted(spaceId: string): boolean {
  return getSetting(`shared.logged.${spaceId}`, "") === "1";
}

/**
 * Compares the shared rows with how they were last logged and writes what
 * differs, crediting `who`. Call it before merging (own edits) and after each
 * person's file is merged (their edits).
 */
export function recordChanges(spaceId: string, rows: Record<SyncedTable, Row[]>, who: Who): number {
  const sqlite = getSqlite();
  const get = sqlite.prepare(`SELECT content FROM shared_logged WHERE space_id = ? AND table_name = ? AND row_id = ?`);
  let written = 0;
  sqlite.transaction(() => {
    for (const table of SYNCED_TABLES) {
      const present = new Set<string>();
      for (const row of rows[table]) {
        const id = String(row.id);
        present.add(id);
        const now = content(table, row);
        const logged = get.get(spaceId, table, id) as { content: string } | undefined;
        const { label, context } = describeRow(table, row);
        const at = Number(row.updated_at ?? Date.now());
        if (!logged) {
          insert(spaceId, table, id, who, { label, context, action: "added", at });
          written += 1;
        } else {
          const before = JSON.parse(logged.content) as Record<string, unknown>;
          const fields = Object.keys(now).filter((key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(now[key] ?? null));
          if (fields.length === 0) continue;
          insert(spaceId, table, id, who, {
            label,
            context,
            action: "edited",
            at,
            fields,
            before: Object.fromEntries(fields.map((key) => [key, clip(before[key] ?? null)])),
            after: Object.fromEntries(fields.map((key) => [key, clip(now[key] ?? null)])),
          });
          written += 1;
        }
        writeLogged(spaceId, table, id, now);
      }
      // Rows logged earlier that are no longer there.
      const gone = sqlite
        .prepare(`SELECT row_id, content FROM shared_logged WHERE space_id = ? AND table_name = ?`)
        .all(spaceId, table) as Array<{ row_id: string; content: string }>;
      for (const entry of gone) {
        if (present.has(entry.row_id)) continue;
        const before = JSON.parse(entry.content) as Row;
        const { label, context } = describeRow(table, before);
        insert(spaceId, table, entry.row_id, who, { label, context, action: "deleted", at: Date.now() });
        sqlite.prepare(`DELETE FROM shared_logged WHERE space_id = ? AND table_name = ? AND row_id = ?`).run(spaceId, table, entry.row_id);
        written += 1;
      }
    }
  })();
  return written;
}

/** A clash was settled: keep the version that lost, so it can be put back. */
export function logResolution(
  spaceId: string,
  table: SyncedTable,
  rowId: string,
  fields: string[],
  lost: Record<string, unknown>,
  kept: Record<string, unknown>,
  choice: "mine" | "theirs",
  otherName: string,
  rowAfter: Row | undefined,
): void {
  const { label, context } = rowAfter ? describeRow(table, rowAfter) : { label: KIND_WORDS[table], context: null };
  insert(spaceId, table, rowId, { member: "You", mine: true }, {
    label,
    context,
    action: "resolved",
    at: Date.now(),
    fields,
    before: Object.fromEntries(fields.map((key) => [key, clip(lost[key] ?? null)])),
    after: Object.fromEntries(fields.map((key) => [key, clip(kept[key] ?? null)])),
    note: choice === "mine" ? `kept yours; ${otherName}'s version was replaced` : `used ${otherName}'s version; yours was replaced`,
  });
  if (rowAfter) writeLogged(spaceId, table, rowId, content(table, rowAfter));
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

function toEntry(row: LogRow): ActivityEntry {
  const before = row.before_json ? (JSON.parse(row.before_json) as Record<string, unknown>) : null;
  return {
    id: row.id,
    spaceId: row.space_id,
    table: row.table_name,
    rowId: row.row_id,
    label: row.label,
    context: row.context,
    action: row.action,
    member: row.member,
    mine: !!row.mine,
    at: row.at,
    fields: JSON.parse(row.fields) as string[],
    before,
    after: row.after_json ? (JSON.parse(row.after_json) as Record<string, unknown>) : null,
    note: row.note,
    restoredAt: row.restored_at,
    canRestore: (row.action === "edited" || row.action === "resolved") && !!before && row.restored_at === null,
  };
}

export function recentActivity(limit = 60, spaceId?: string): ActivityEntry[] {
  const rows = spaceId
    ? getSqlite().prepare(`SELECT * FROM activity_log WHERE space_id = ? ORDER BY at DESC, rowid DESC LIMIT ?`).all(spaceId, limit)
    : getSqlite().prepare(`SELECT * FROM activity_log ORDER BY at DESC, rowid DESC LIMIT ?`).all(limit);
  return (rows as LogRow[]).map(toEntry);
}

export function lastActivityAt(spaceId: string): number | null {
  const row = getSqlite().prepare(`SELECT MAX(at) AS at FROM activity_log WHERE space_id = ?`).get(spaceId) as { at: number | null };
  return row.at;
}

export function seenAt(): number {
  return Number(getSetting("activity.seen_at", "0")) || 0;
}

export function markActivitySeen(): void {
  setSetting("activity.seen_at", String(Date.now()));
}

/** Entries from other people since the last "mark as seen". */
export function unseenCount(): number {
  return (
    getSqlite()
      .prepare(`SELECT COUNT(*) AS n FROM activity_log WHERE mine = 0 AND at > ?`)
      .get(seenAt()) as { n: number }
  ).n;
}

/**
 * Puts a change back: writes the earlier values into the row as a new edit of
 * this person's, which then travels like any other. A later change to the same
 * field by someone else is asked about as a clash, as usual.
 */
export function restoreChange(entryId: string): { ok: boolean; message: string; spaceId?: string } {
  const sqlite = getSqlite();
  const entry = sqlite.prepare(`SELECT * FROM activity_log WHERE id = ?`).get(entryId) as LogRow | undefined;
  if (!entry) return { ok: false, message: "That entry is gone." };
  const parsed = toEntry(entry);
  if (!parsed.canRestore || !parsed.before) return { ok: false, message: "That one can't be put back." };
  const table = parsed.table;
  const row = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(parsed.rowId) as Row | undefined;
  if (!row) return { ok: false, message: "The item has since been deleted, so there is nothing to put it back into." };

  const columns = columnsOf(table);
  const keys = Object.keys(parsed.before).filter((key) => columns.has(key) && !NOISE.has(key));
  if (keys.length === 0) return { ok: false, message: "Nothing to put back." };
  const at = Math.max(Date.now(), Number(row.updated_at ?? 0) + 1);
  const current = content(table, row);
  sqlite.transaction(() => {
    sqlite
      .prepare(`UPDATE ${table} SET ${keys.map((key) => `"${key}" = @${key}`).join(", ")}, updated_at = @__at WHERE id = @__id`)
      .run({ ...Object.fromEntries(keys.map((key) => [key, parsed.before![key]])), __at: at, __id: parsed.rowId });
    sqlite.prepare(`UPDATE activity_log SET restored_at = ? WHERE id = ?`).run(at, entry.id);
    const after = sqlite.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(parsed.rowId) as Row;
    const { label, context } = describeRow(table, after);
    insert(parsed.spaceId, table, parsed.rowId, { member: "You", mine: true }, {
      label,
      context,
      action: "restored",
      at,
      fields: keys,
      before: Object.fromEntries(keys.map((key) => [key, clip(current[key] ?? null)])),
      after: Object.fromEntries(keys.map((key) => [key, clip(parsed.before![key])])),
      note: "put back an earlier version",
    });
    writeLogged(parsed.spaceId, table, parsed.rowId, content(table, after));
  })();
  return { ok: true, message: "Put back. It reaches the other people on the next sync.", spaceId: parsed.spaceId };
}

/** Removes one line from the Changes list. Only the list: the item itself and what was shared are untouched. */
export function removeActivityEntry(entryId: string): void {
  getSqlite().prepare(`DELETE FROM activity_log WHERE id = ?`).run(entryId);
}

/** Empties the Changes list. The next sync logs only what changes from here on. */
export function clearActivity(): void {
  getSqlite().prepare(`DELETE FROM activity_log`).run();
}
