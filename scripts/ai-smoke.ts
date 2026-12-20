/**
 * Smoke test for the AI features, in a throwaway database against a stand-in
 * service on this computer. Nothing is sent anywhere and no real key is read.
 *
 *   npm run smoke:ai
 */
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";

const tmp = mkdtempSync(path.join(os.tmpdir(), "ts-ai-"));
process.env.TOTAL_SUBMISSION_DATA_DIR = tmp;
process.env.TOTAL_SUBMISSION_DOCUMENTS_DIR = path.join(tmp, "docs");
process.env.HOME = tmp; // hides this Mac's keychain entries
for (const name of ["OPENCODE", "OPENROUTER", "TOTAL_SUBMISSION_ANTHROPIC", "TOTAL_SUBMISSION_CUSTOM"]) {
  delete process.env[`${name}_API_KEY`];
}

const { closeDb, getDb } = await import("../src/server/db");
const { applicationRequirements, applications, llmRuns, opportunities } = await import("../src/server/db/schema");
const { ensureDataDirs } = await import("../src/server/db/paths");
const { setSetting } = await import("../src/server/settings");
const { clearSecretCache } = await import("../src/server/secrets");
const client = await import("../src/server/llm/client");
const { checkApplication, draftAnswer } = await import("../src/server/llm/drafting");
ensureDataDirs();

let failures = 0;
const check = (label: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

/** Refuses the strict request once, as many compatible services do. */
const seen: Array<{ url: string; body: Record<string, unknown>; auth: string }> = [];
const server = createServer((request, response) => {
  let raw = "";
  request.on("data", (chunk) => (raw += chunk));
  request.on("end", () => {
    const body = JSON.parse(raw);
    seen.push({ url: request.url ?? "", body, auth: String(request.headers.authorization) });
    if (body.response_format) {
      response.writeHead(400).end('{"error":"response_format is not supported"}');
      return;
    }
    const answer = body.messages[0].content.includes("before it is submitted")
      ? { summary: "One gap.", issues: [{ severity: "consider", where: "Call", problem: "No budget." }] }
      : { draft: "I make short films.", notes: ["Add a year."] };
    response.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`` } }],
        usage: { prompt_tokens: 100, completion_tokens: 20 },
      }),
    );
  });
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;

const db = getDb();
db.insert(opportunities).values({ id: "o1", title: "Test call" }).run();
db.insert(applications).values({ id: "a1", opportunityId: "o1", title: "Test application" }).run();
db.insert(applicationRequirements)
  .values({ id: "r1", applicationId: "a1", label: "Biography", kind: "form_field", wordLimit: 2, answerMarkdown: "one two three" })
  .run();
const draft = () =>
  draftAnswer({ applicationId: "a1", requirementId: "r1", current: "my notes", answerIds: [], instructions: "" });

check("no key: nothing shows", !client.aiKeyAdded() && client.aiReady() === null);
const refused = await draft();
check("no key: draft refused", !refused.ok && /key configured/.test(refused.error));
check("no key: nothing sent or recorded", seen.length === 0 && db.select().from(llmRuns).all().length === 0);

process.env.TOTAL_SUBMISSION_CUSTOM_API_KEY = "test-key-not-real";
clearSecretCache();
check("key for another provider: card only", client.aiKeyAdded() && client.aiReady() === null);

setSetting("llm.base_url", "https://old.example.com");
check("an older shared base URL stays with its provider", client.baseUrlFor("opencode") === "https://old.example.com");
check("and never reaches the custom one", client.baseUrlFor("custom") === "");

setSetting("llm.provider", "custom");
setSetting("llm.model_custom", "stand-in");
setSetting("llm.model_extract", "stand-in");
check("custom without a base URL stays hidden", client.aiReady() === null);
setSetting("llm.base_url_custom", "http://example.com/v1");
check("plain http to another computer is refused", client.aiReady() === null);
setSetting("llm.base_url_custom", base);
check("ready once set up", client.aiReady()?.host.startsWith("127.0.0.1") === true);

const drafted = await draft();
check("draft comes back", drafted.ok && drafted.draft === "I make short films.", drafted.ok ? "" : drafted.error);
check("retried without the schema", seen.length === 2 && !seen[1].body.response_format);
check("to the chat completions path", seen[1].url === "/v1/chat/completions");

const reviewed = await checkApplication("a1");
check(
  "check adds counted problems to the model's",
  reviewed.ok && reviewed.issues.some((i) => /limit is 2/.test(i.problem)) && reviewed.issues.some((i) => i.problem === "No budget."),
);

setSetting("llm.enabled", "false");
check("switched off: hidden", client.aiReady() === null);
const off = await draft();
check("switched off: refused", !off.ok);
setSetting("llm.enabled", "true");
setSetting("llm.monthly_cap_usd", "0");
const before = seen.length;
const capped = await draft();
check("cap of 0 stops calls", !capped.ok && /cap/.test(capped.error) && seen.length === before);

server.close();
closeDb();
if (failures > 0) process.exit(1);
