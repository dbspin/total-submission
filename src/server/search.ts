import { getSqlite } from "./db";

export type SearchKind = "opportunity" | "note" | "project" | "application" | "answer" | "job";

export type SearchHit = {
  kind: SearchKind;
  refId: string;
  title: string;
  snippet: string;
  score: number;
};

const FTS_BY_KIND: Record<SearchKind, string> = {
  opportunity: "opportunity_fts",
  note: "note_fts",
  project: "project_fts",
  application: "application_fts",
  answer: "answer_fts",
  job: "job_fts",
};

export const SEARCH_KIND_LABELS: Record<SearchKind, string> = {
  opportunity: "Opportunity",
  note: "Note",
  project: "Project",
  application: "Application",
  answer: "Answer bank",
  job: "Job",
};

/**
 * Turns free text into a safe FTS5 match expression.
 *
 * Every token is quoted so a stray `"` or `*` from the user can never become an
 * operator, and the trailing token gets a prefix wildcard so search feels live
 * while typing.
 */
export function toMatchQuery(input: string): string | null {
  const tokens = input
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((token) => token.length > 0);
  if (!tokens || tokens.length === 0) return null;

  const quoted = tokens.map((token, index) =>
    index === tokens.length - 1 ? `"${token}"*` : `"${token}"`,
  );
  return quoted.join(" AND ");
}

/**
 * Global search across all tabs. Returns rows ordered best-first.
 * On an empty result set we retry with OR so multi-word queries still surface
 * something useful rather than nothing at all.
 */
export function searchAll(
  query: string,
  options: { kinds?: SearchKind[]; limit?: number } = {},
): SearchHit[] {
  const match = toMatchQuery(query);
  if (!match) return [];

  const kinds = options.kinds ?? (Object.keys(FTS_BY_KIND) as SearchKind[]);
  const limit = options.limit ?? 25;
  const sqlite = getSqlite();

  const run = (expression: string): SearchHit[] => {
    const parts = kinds.map(
      (kind) => `SELECT '${kind}' AS kind, ref_id AS refId, title,
        snippet(${FTS_BY_KIND[kind]}, 1, '[', ']', '…', 14) AS snippet,
        bm25(${FTS_BY_KIND[kind]}) AS score
        FROM ${FTS_BY_KIND[kind]} WHERE ${FTS_BY_KIND[kind]} MATCH ?`,
    );
    const statement = sqlite.prepare(
      `${parts.join(" UNION ALL ")} ORDER BY score ASC LIMIT ?`,
    );
    return statement.all(...kinds.map(() => expression), limit) as SearchHit[];
  };

  const strict = run(match);
  if (strict.length > 0) return strict;

  const loose = match.replaceAll(" AND ", " OR ");
  return loose === match ? strict : run(loose);
}
