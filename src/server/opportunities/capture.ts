import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";

import { getDb } from "../db";
import { opportunities, type Discipline, type OpportunityKind } from "../db/schema";
import { stripHtml, cleanText } from "../jobs/normalise";
import { callJson } from "../llm/client";
import { fetchDocument } from "../scrapers/http";
import { parseLooseDate } from "../scrapers/dates";
import { getSetting } from "../settings";

/**
 * "Add from a link" — the one AI touchpoint in the app.
 *
 * A page nobody has written an adapter for can still be captured: fetch it,
 * send the text, get structured fields back. Two cost controls matter here:
 * the result is cached by URL + content hash (so a page is parsed once, ever),
 * and the call only happens when the user asks for it.
 */

const EXTRACT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "kind", "summary", "disciplines", "deadline", "amount", "eligibility"],
  properties: {
    title: { type: "string" },
    kind: {
      type: "string",
      enum: ["scheme", "open_call", "residency", "publication", "festival", "commission", "training", "other"],
    },
    summary: { type: "string" },
    disciplines: { type: "array", items: { type: "string" } },
    /** ISO date (YYYY-MM-DD) or empty string. */
    deadline: { type: "string" },
    /** Verbatim money text, or empty string. */
    amount: { type: "string" },
    eligibility: { type: "string" },
  },
} as const;

type ExtractResult = {
  title: string;
  kind: string;
  summary: string;
  disciplines: string[];
  deadline: string;
  amount: string;
  eligibility: string;
};

const SYSTEM = [
  "You extract funding and publication opportunities from web pages for an Irish writer and director.",
  "Return only fields you can support from the page. Use an empty string when a field is not stated.",
  "The deadline must be an ISO date (YYYY-MM-DD). If only a month and day are given, assume the next",
  "occurrence in the future. If the page shows no deadline, return an empty string.",
].join(" ");

const KINDS: OpportunityKind[] = [
  "scheme",
  "open_call",
  "residency",
  "publication",
  "festival",
  "commission",
  "training",
  "other",
];

const DISCIPLINES: Discipline[] = [
  "film",
  "tv",
  "documentary",
  "animation",
  "literature",
  "poetry",
  "fiction",
  "nonfiction",
  "theatre",
  "visual",
  "music",
  "radio",
  "multidisciplinary",
];

export type CaptureResult =
  | { ok: true; id: string; cached: boolean; costUsd: number }
  | { ok: false; error: string };

export async function captureOpportunityFromUrl(rawUrl: string): Promise<CaptureResult> {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "That doesn't look like a URL." };
  }
  if (!/^https?:$/.test(url.protocol)) {
    return { ok: false, error: "Only http and https pages can be captured." };
  }

  let page: string;
  try {
    const response = await fetchDocument(url.toString(), {}, "text/html,application/xhtml+xml");
    page = response.body;
  } catch (error) {
    return {
      ok: false,
      error: `Could not fetch that page: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const text = stripHtml(page).slice(0, 8000);
  if (text.length < 200) {
    return { ok: false, error: "That page had almost no readable text to work from." };
  }

  const hash = createHash("sha256").update(`${url.toString()}|${text}`).digest("hex").slice(0, 32);

  const db = getDb();
  const existing = db
    .select({ id: opportunities.id })
    .from(opportunities)
    .where(eq(opportunities.contentHash, hash))
    .get();
  if (existing) return { ok: true, id: existing.id, cached: true, costUsd: 0 };

  const result = await callJson<ExtractResult>({
    feature: "url_capture",
    schema: EXTRACT_SCHEMA as unknown as Record<string, unknown>,
    schemaName: "opportunity",
    maxOutputTokens: 700,
    system: SYSTEM,
    user: `Page URL: ${url.toString()}\n\nPage text:\n${text}`,
  });

  if (!result.ok) return { ok: false, error: result.error };

  const data = result.data;
  const parsedDeadline = data.deadline ? parseLooseDate(data.deadline) : null;
  const kind = (KINDS.includes(data.kind as OpportunityKind) ? data.kind : "scheme") as OpportunityKind;
  const disciplines = data.disciplines
    .map((value) => value.toLowerCase())
    .filter((value): value is Discipline => (DISCIPLINES as string[]).includes(value));

  const id = crypto.randomUUID();
  const now = new Date();
  const amount = cleanText(data.amount).slice(0, 120);
  const summaryParts = [data.summary.trim(), amount ? `Amount: ${amount}` : ""].filter(Boolean);

  db.insert(opportunities)
    .values({
      id,
      sourceId: null,
      title: data.title.trim() || url.hostname,
      kind,
      disciplines,
      summary: summaryParts.join(" · ") || null,
      descriptionMd: null,
      eligibilityMd: data.eligibility.trim() || null,
      url: url.toString(),
      status: parsedDeadline?.date ? "open" : "unknown",
      closesAt: parsedDeadline?.date ?? null,
      deadlineNote: data.deadline || null,
      confidence: 0.6,
      contentHash: hash,
      firstSeenAt: now,
      lastSeenAt: now,
    })
    .run();

  return { ok: true, id, cached: false, costUsd: result.costUsd };
}

/** Exposed so Settings can show which model a capture will use. */
export function captureModel(): string {
  return getSetting("llm.model_extract", "glm-5.3");
}
