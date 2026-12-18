import { asc, eq } from "drizzle-orm";

import { countWords } from "@/lib/utils";
import { getDb } from "../db";
import { answerBank, type AnswerBankEntry } from "../db/schema";

/** The reusable text every application keeps asking for, at fixed lengths. */
export const ANSWER_VARIANTS = [
  { value: "bio", label: "Bio" },
  { value: "cv_profile", label: "CV profile" },
  { value: "synopsis", label: "Synopsis" },
  { value: "statement", label: "Artist / writer statement" },
  { value: "project_description", label: "Project description" },
  { value: "cover_letter", label: "Cover letter" },
  { value: "other", label: "Other" },
] as const;

export type AnswerVariant = (typeof ANSWER_VARIANTS)[number]["value"];

export const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "ga", label: "Gaeilge" },
] as const;

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "answer"
  );
}

export function listAnswers(): Array<AnswerBankEntry & { words: number }> {
  return getDb()
    .select()
    .from(answerBank)
    .orderBy(asc(answerBank.variant), asc(answerBank.wordLimit), asc(answerBank.label))
    .all()
    .map((row) => ({ ...row, words: countWords(row.bodyMd) }));
}

export function getAnswer(id: string): AnswerBankEntry | null {
  return getDb().select().from(answerBank).where(eq(answerBank.id, id)).get() ?? null;
}

export type AnswerInput = {
  id?: string;
  label: string;
  bodyMd: string;
  variant: AnswerVariant;
  wordLimit?: number | null;
  language: "en" | "ga";
};

/**
 * Saves an answer.
 *
 * The identity is (key, language) so re-saving the same label in the same
 * language updates in place rather than accumulating duplicates.
 */
export function saveAnswer(input: AnswerInput): string {
  const db = getDb();
  const now = new Date();
  const key = slugify(input.label);
  const wordLimit = input.wordLimit && input.wordLimit > 0 ? Math.round(input.wordLimit) : null;

  if (input.id) {
    db.update(answerBank)
      .set({
        label: input.label,
        bodyMd: input.bodyMd,
        variant: input.variant,
        wordLimit,
        language: input.language,
        key,
        updatedAt: now,
      })
      .where(eq(answerBank.id, input.id))
      .run();
    return input.id;
  }

  const existing = db
    .select({ id: answerBank.id })
    .from(answerBank)
    .where(eq(answerBank.key, key))
    .all()
    .find(() => true);

  const id = crypto.randomUUID();

  db.insert(answerBank)
    .values({
      id,
      key,
      label: input.label,
      bodyMd: input.bodyMd,
      variant: input.variant,
      wordLimit,
      language: input.language,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [answerBank.key, answerBank.language],
      set: {
        label: input.label,
        bodyMd: input.bodyMd,
        variant: input.variant,
        wordLimit,
        updatedAt: now,
      },
    })
    .run();

  void existing;
  return id;
}

export function deleteAnswer(id: string): void {
  getDb().delete(answerBank).where(eq(answerBank.id, id)).run();
}
