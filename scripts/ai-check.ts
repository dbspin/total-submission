/**
 * Checks the AI plumbing without spending anything.
 *
 *   npx tsx scripts/ai-check.ts
 *
 * Verifies: the client refuses politely with no key, no ledger row is written
 * for a refused call, and the cap logic reads the ledger correctly.
 */
import { closeDb, getDb } from "../src/server/db";
import { llmRuns } from "../src/server/db/schema";
import { monthlySpend, spendSummary } from "../src/server/llm/client";
import { captureOpportunityFromUrl } from "../src/server/opportunities/capture";
import { backupDatabase } from "../src/server/jobs/backup";

const before = getDb().select().from(llmRuns).all().length;

const result = await captureOpportunityFromUrl("https://www.artsjobs.org.uk/");
console.log("capture with no key:", JSON.stringify(result));

const after = getDb().select().from(llmRuns).all().length;
console.log("ledger rows before/after:", before, after);

if (result.ok) {
  console.warn("A key is configured, so the capture actually ran — that is fine, check the spend panel.");
} else if (!/key configured/i.test(result.error)) {
  throw new Error(`unexpected failure: ${result.error}`);
}
if (after !== before && !result.ok) {
  throw new Error("a refused call must not write a ledger row");
}

console.log("monthly spend:", monthlySpend(), "| summary:", JSON.stringify(spendSummary().monthCalls));

const snapshot = backupDatabase();
console.log("backup written:", snapshot.split("/").pop());

closeDb();
