import { sql } from "drizzle-orm";

import { getDb } from "../db";
import { opportunities, sources, type Discipline, type OpportunityKind } from "../db/schema";
import { dublinDate } from "../scrapers/dates";

/**
 * Add a funding opportunity by typing it in. No AI, no key, no network: whatever
 * the person typed is stored as given. Unknown dates stay null.
 */

export type ManualOpportunityInput = {
  title: string;
  funder?: string;
  url?: string;
  /** YYYY-MM-DD from a date input, or empty. */
  deadline?: string;
  /** Free text such as "up to €10,000" or "€5,000–€10,000". */
  amount?: string;
  eligibility?: string;
  notes?: string;
  kind?: string;
  disciplines?: string[];
};

export type ManualOpportunityResult = { ok: true; id: string } | { ok: false; error: string };

const KINDS: OpportunityKind[] = ["scheme", "open_call", "residency", "publication", "festival", "commission", "training", "other"];
const DISCIPLINES: Discipline[] = [
  "film", "tv", "documentary", "animation", "literature", "poetry", "fiction",
  "nonfiction", "theatre", "visual", "music", "radio", "multidisciplinary",
];

/** Pulls whole-number amounts out of text: "€5,000 – €10,000" → [5000, 10000]. */
export function parseAmounts(text: string): { min: number | null; max: number | null } {
  const numbers = [...text.matchAll(/\d[\d,]*(?:\.\d+)?\s*(k\b)?/gi)]
    .map((m) => {
      const raw = m[0].replace(/,/g, "").trim();
      const value = parseFloat(raw);
      return /k$/i.test(raw) ? value * 1000 : value;
    })
    .filter((n) => Number.isFinite(n) && n >= 1);
  if (numbers.length === 0) return { min: null, max: null };
  const max = Math.round(Math.max(...numbers));
  const min = numbers.length > 1 ? Math.round(Math.min(...numbers)) : null;
  return { min, max };
}

export function addManualOpportunity(input: ManualOpportunityInput): ManualOpportunityResult {
  const title = (input.title ?? "").trim();
  if (!title) return { ok: false, error: "A title is needed." };

  let url: string | null = null;
  const rawUrl = (input.url ?? "").trim();
  if (rawUrl) {
    try {
      const parsed = new URL(/^[a-z]+:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error("scheme");
      url = parsed.toString();
    } catch {
      return { ok: false, error: "That link doesn't look right. Leave it empty or use a web address." };
    }
  }

  let closesAt: Date | null = null;
  const deadline = (input.deadline ?? "").trim();
  if (deadline) {
    const m = deadline.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return { ok: false, error: "The deadline should be a date." };
    closesAt = dublinDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 17, 0);
  }

  const db = getDb();
  const funder = (input.funder ?? "").trim();
  const source = funder
    ? db.select({ id: sources.id }).from(sources).where(sql`lower(${sources.name}) = lower(${funder})`).get()
    : undefined;

  const amountText = (input.amount ?? "").trim().slice(0, 120);
  const { min, max } = parseAmounts(amountText);
  const eligibility = (input.eligibility ?? "").trim();
  const notes = (input.notes ?? "").trim();

  const summary =
    [funder && !source ? `Funder: ${funder}` : "", amountText ? `Amount: ${amountText}` : ""]
      .filter(Boolean)
      .join(" · ") || null;

  const kind = (KINDS as string[]).includes(input.kind ?? "") ? (input.kind as OpportunityKind) : "scheme";
  const disciplines = (input.disciplines ?? []).filter((d): d is Discipline => (DISCIPLINES as string[]).includes(d));

  const id = crypto.randomUUID();
  const now = new Date();
  db.insert(opportunities)
    .values({
      id,
      sourceId: source?.id ?? null,
      title: title.slice(0, 200),
      kind,
      disciplines,
      summary,
      descriptionMd: notes || null,
      amountMin: min,
      amountMax: max,
      eligibilityMd: eligibility || null,
      url,
      status: closesAt ? "open" : "unknown",
      closesAt,
      deadlineNote: closesAt ? null : "No deadline entered",
      confidence: 1,
      firstSeenAt: now,
      lastSeenAt: now,
    })
    .run();

  return { ok: true, id };
}
