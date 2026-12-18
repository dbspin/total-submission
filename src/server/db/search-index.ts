import type BetterSqlite3 from "better-sqlite3";

/**
 * FTS5 search index.
 *
 * Drizzle cannot express virtual tables, so they are created here and kept in
 * sync with database triggers. Each FTS table mirrors the implicit rowid of its
 * source table, which makes the update/delete triggers trivial and means we
 * never have to re-index by hand.
 */

type FtsSpec = {
  table: string;
  /** Column list after `rowid` in the mirror table. */
  columns: string;
  /** SQL expression building the searchable text from the `new` pseudo-row. */
  values: string;
};

const SPECS: FtsSpec[] = [
  {
    table: "opportunity_fts",
    columns: "ref_id, title, body, tags",
    values:
      "new.id, new.title, coalesce(new.summary,'') || ' ' || coalesce(new.description_md,'') || ' ' || coalesce(new.eligibility_md,''), coalesce(new.disciplines,'[]') || ' ' || coalesce(new.kind,'')",
  },
  {
    table: "note_fts",
    columns: "ref_id, title, body, tags",
    values: "new.id, new.title, new.body_md, coalesce(new.tags,'[]')",
  },
  {
    table: "project_fts",
    columns: "ref_id, title, body, tags",
    values:
      "new.id, new.title, coalesce(new.logline,'') || ' ' || coalesce(new.synopsis_md,''), coalesce(new.tags,'[]') || ' ' || coalesce(new.format,'') || ' ' || coalesce(new.stage,'')",
  },
  {
    table: "application_fts",
    columns: "ref_id, title, body, tags",
    values: "new.id, new.title, coalesce(new.outcome_notes,''), coalesce(new.status,'')",
  },
  {
    table: "answer_fts",
    columns: "ref_id, title, body, tags",
    values:
      "new.id, new.label, new.body_md, coalesce(new.variant,'') || ' ' || coalesce(new.tags,'[]')",
  },
  {
    table: "job_fts",
    columns: "ref_id, title, body, tags",
    values:
      "new.id, new.title, coalesce(new.employer,'') || ' ' || coalesce(new.description_md,'') || ' ' || coalesce(new.region,'') || ' ' || coalesce(new.city,''), coalesce(new.country,'') || ' ' || coalesce(new.category_key,'') || ' ' || coalesce(new.contract_type,'')",
  },
];

const SOURCE_TABLES: Record<string, string> = {
  opportunity_fts: "opportunities",
  note_fts: "research_notes",
  project_fts: "projects",
  application_fts: "applications",
  answer_fts: "answer_bank",
  job_fts: "jobs",
};

/** Creates the FTS5 tables and their sync triggers. Idempotent. */
export function ensureSearchIndex(sqlite: BetterSqlite3.Database): void {
  const hasFts5 = sqlite
    .prepare("SELECT 1 FROM pragma_compile_options WHERE compile_options LIKE '%FTS5%'")
    .get();
  if (!hasFts5) {
    console.warn("[search] SQLite build has no FTS5 — falling back to LIKE search");
    return;
  }

  for (const spec of SPECS) {
    const source = SOURCE_TABLES[spec.table];
    if (!source) continue;

    sqlite.exec(
      `CREATE VIRTUAL TABLE IF NOT EXISTS ${spec.table} USING fts5(
         ref_id UNINDEXED, title, body, tags, tokenize='porter unicode61'
       );`,
    );

    // Dropped first so a schema fix reaches machines that already ran an older build.
    for (const suffix of ["ai", "ad", "au"]) {
      sqlite.exec(`DROP TRIGGER IF EXISTS ${spec.table}_${suffix};`);
    }

    sqlite.exec(`CREATE TRIGGER ${spec.table}_ai AFTER INSERT ON ${source} BEGIN
      INSERT INTO ${spec.table}(rowid, ${spec.columns}) VALUES (new.rowid, ${spec.values});
    END;`);

    // A plain FTS5 table can be pruned by rowid, which is far less brittle than
    // the special 'delete' command (it needs the exact original column values).
    sqlite.exec(`CREATE TRIGGER ${spec.table}_ad AFTER DELETE ON ${source} BEGIN
      DELETE FROM ${spec.table} WHERE rowid = old.rowid;
    END;`);

    sqlite.exec(`CREATE TRIGGER ${spec.table}_au AFTER UPDATE ON ${source} BEGIN
      DELETE FROM ${spec.table} WHERE rowid = old.rowid;
      INSERT INTO ${spec.table}(rowid, ${spec.columns}) VALUES (new.rowid, ${spec.values});
    END;`);
  }
}
