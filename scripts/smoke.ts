/**
 * End-to-end smoke test for the data layer: writes a row, finds it through
 * FTS5 search, then cleans up. Run with `npm run smoke`.
 */
import { eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/server/db";
import { opportunities, researchNotes } from "../src/server/db/schema";
import { searchAll, toMatchQuery } from "../src/server/search";

const db = getDb();

const opportunityId = crypto.randomUUID();
const noteId = crypto.randomUUID();

function cleanup() {
  db.delete(opportunities).where(eq(opportunities.id, opportunityId)).run();
  db.delete(researchNotes).where(eq(researchNotes.id, noteId)).run();
}

try {
  db.insert(opportunities)
    .values({
      id: opportunityId,
      sourceId: "arts-council-ie",
      title: "Bursary Award — Round 1",
      summary: "Time and resources to think, research and develop your practice.",
      disciplines: ["film", "literature"],
      kind: "scheme",
      status: "open",
    })
    .run();

  db.insert(researchNotes)
    .values({
      id: noteId,
      title: "Bursary notes",
      bodyMd: "They want evidence of a developing practice, not a finished project.",
      tags: ["arts-council"],
    })
    .run();

  const opportunityHits = searchAll("bursary", { kinds: ["opportunity"] });
  const noteHits = searchAll("developing practice", { kinds: ["note"] });

  if (opportunityHits.length === 0) throw new Error("opportunity search returned nothing");
  if (noteHits.length === 0) throw new Error("note search returned nothing");

  console.log("match query:", toMatchQuery("Bursary award!"));
  console.log("opportunity hit:", opportunityHits[0]);
  console.log("note hit:", noteHits[0]);
  console.log("smoke: OK");
} finally {
  cleanup();
  closeDb();
}
