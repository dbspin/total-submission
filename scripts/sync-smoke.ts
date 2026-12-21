/**
 * Smoke test for sync between computers.
 *
 *   npx tsx scripts/sync-smoke.ts
 *
 * Simulates two Macs with two throwaway data folders and one shared folder,
 * each step running in its own process (the database handle is per process).
 * Checks: first contact (including the same project created on both), edits
 * in both directions, deletions, the later edit winning, and that an
 * application arrives with its funding call and checklist, and (version 2) that
 * research notes, the answer bank, attached files with their bytes, starred
 * jobs and preferences travel — while keys, machine addresses and the
 * database file itself do not. Uses invented data only; touches nothing in
 * ./data.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { describeFolderError, probeSyncFolder } from "../src/server/sync/folder-access";

type Step = () => unknown;

const STEPS: Record<string, Step> = {};
const step = (name: string, fn: Step) => (STEPS[name] = fn);

/* ------------------------------------------------------------------ */
/* Steps (run inside a child process with its own data folder)         */
/* ------------------------------------------------------------------ */

async function steps() {
  const { getDb, getSqlite, closeDb } = await import("../src/server/db");
  const schema = await import("../src/server/db/schema");
  const { eq } = await import("drizzle-orm");
  const { createProject, updateProject, addSubmission, deleteSubmission, saveBytes, deleteFile } = await import(
    "../src/server/projects/service"
  );
  const { createApplicationFromOpportunity } = await import("../src/server/applications/service");
  const { runSync } = await import("../src/server/sync/engine");
  const { setSetting, getSetting } = await import("../src/server/settings");

  const projectByTitle = (title: string) =>
    getDb().select().from(schema.projects).where(eq(schema.projects.title, title)).get();

  step("setup", () => setSetting("sync.folder", process.env.SHARED!));
  step("sync", () => runSync().message);

  step("a:create", () => {
    const shared = createProject({ title: "Shared film", format: "feature", logline: "from A" });
    addSubmission({ projectId: shared, outlet: "Cork Film Festival", kind: "festival", submittedAt: new Date("2026-10-01") });
    addSubmission({ projectId: shared, outlet: "Galway Film Fleadh", kind: "festival", submittedAt: new Date("2026-11-01") });
    createProject({ title: "Same title", format: "novel", logline: "created on A" });

    const opportunityId = crypto.randomUUID();
    getDb()
      .insert(schema.opportunities)
      .values({
        id: opportunityId,
        sourceId: "arts-council-ie",
        title: "Smoke Bursary",
        url: "https://example.org/smoke-bursary",
        status: "open",
      })
      .run();
    const applicationId = createApplicationFromOpportunity(opportunityId)!;
    getDb()
      .update(schema.applications)
      .set({ projectId: shared, updatedAt: new Date() })
      .where(eq(schema.applications.id, applicationId))
      .run();
    getDb()
      .insert(schema.applicationRequirements)
      .values({ id: crypto.randomUUID(), applicationId, label: "Artist statement", answerMarkdown: "A draft" })
      .run();
  });

  step("a:focus", () => {
    const application = getDb().select().from(schema.applications).get()!;
    getDb()
      .insert(schema.focusLog)
      .values({ id: crypto.randomUUID(), subjectType: "application", subjectId: application.id, action: "snoozed", until: new Date(Date.now() + 5 * 86_400_000), label: "Not now" })
      .run();
  });

  step("focus-count", () => {
    const row = getSqlite().prepare("SELECT subject_id FROM focus_log").all() as Array<{ subject_id: string }>;
    const app = getSqlite().prepare("SELECT id FROM applications").get() as { id: string } | undefined;
    return { count: row.length, matchesApplication: !!app && row[0]?.subject_id === app.id };
  });

  step("b:create", () => {
    createProject({ title: "Same title", format: "novel", logline: "created on B" });
    createProject({ title: "B only", format: "poem" });
  });

  step("list", () => {
    const sqlite = getSqlite();
    return {
      projects: (sqlite.prepare("SELECT title, logline FROM projects ORDER BY title").all() as Array<{ title: string; logline: string | null }>),
      submissions: (sqlite.prepare("SELECT outlet FROM project_submissions ORDER BY outlet").all() as Array<{ outlet: string }>).map((r) => r.outlet),
      applications: sqlite
        .prepare(
          `SELECT a.title, o.title AS opportunity, p.title AS project
           FROM applications a LEFT JOIN opportunities o ON o.id = a.opportunity_id
           LEFT JOIN projects p ON p.id = a.project_id`,
        )
        .all(),
      requirements: sqlite.prepare("SELECT label, answer_markdown AS answer FROM application_requirements").all(),
    };
  });

  step("b:edit", () => {
    updateProject(projectByTitle("Shared film")!.id, { logline: "edited on B" });
    const cork = getDb()
      .select()
      .from(schema.projectSubmissions)
      .where(eq(schema.projectSubmissions.outlet, "Cork Film Festival"))
      .get()!;
    deleteSubmission(cork.id);
  });

  step("a:edit-same", () => updateProject(projectByTitle("Same title")!.id, { logline: "edited on A" }));

  step("answer", () => {
    // Written without touching updated_at, like updateRequirementAction does.
    getSqlite().prepare("UPDATE application_requirements SET answer_markdown = ?").run(process.env.ANSWER);
  });

  step("a:extras", () => {
    const shared = projectByTitle("Shared film")!;
    const opportunity = getDb().select().from(schema.opportunities).where(eq(schema.opportunities.title, "Smoke Bursary")).get()!;
    getDb()
      .insert(schema.researchNotes)
      .values({ id: crypto.randomUUID(), title: "Smoke note", bodyMd: "first draft", opportunityId: opportunity.id })
      .run();
    getDb()
      .insert(schema.answerBank)
      .values({ id: crypto.randomUUID(), key: "bio", label: "Short bio", bodyMd: "Bio from A", variant: "bio", language: "en" })
      .run();
    getDb()
      .insert(schema.answerBank)
      .values({ id: crypto.randomUUID(), key: "intro", label: "Intro", bodyMd: "Intro from A", variant: "other", language: "en" })
      .run();
    const fileId = saveBytes("project", shared.id, "script.txt", "text/plain", Buffer.from("hello from A"), "script");
    getSqlite().prepare("UPDATE application_requirements SET file_id = ? WHERE label = 'Artist statement'").run(fileId);
    getSqlite()
      .prepare(
        `INSERT INTO jobs (id, source_id, fingerprint, title, url, starred, created_at, updated_at, first_seen_at, last_seen_at)
         VALUES (?, NULL, 'smoke-fp', 'Smoke job', 'https://example.org/smoke-job', 1, ?, ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), Date.now(), Date.now(), Date.now(), Date.now());
    getSqlite()
      .prepare(
        `INSERT INTO jobs (id, source_id, fingerprint, title, url, created_at, updated_at, first_seen_at, last_seen_at)
         VALUES (?, NULL, 'smoke-fp2', 'Ordinary scraped job', 'https://example.org/ordinary', ?, ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), Date.now(), Date.now(), Date.now(), Date.now());
    setSetting("jobs.min_score", "77");
    setSetting("ui.look", "calm");
    setSetting("llm.base_url", "http://machine-a.invalid");
    setSetting("jobs.last_digest_at", "2026-01-01");
    return fileId;
  });

  step("extras", () => {
    const sqlite = getSqlite();
    const fileRows = sqlite.prepare("SELECT id, title, owner_type, storage_path, sha256 FROM files").all() as Array<{
      id: string;
      title: string;
      owner_type: string;
      storage_path: string | null;
      sha256: string | null;
    }>;
    return {
      notes: sqlite
        .prepare(
          `SELECT n.title, n.body_md AS body, o.title AS opportunity FROM research_notes n
           LEFT JOIN opportunities o ON o.id = n.opportunity_id`,
        )
        .all(),
      answers: sqlite.prepare("SELECT key, body_md AS body FROM answer_bank ORDER BY key").all(),
      files: fileRows.map((f) => ({
        title: f.title,
        owner: f.owner_type,
        bytes: f.storage_path && existsSync(f.storage_path) ? readFileSync(f.storage_path, "utf8") : null,
        inOwnFolder: !!f.storage_path && f.storage_path.startsWith(process.env.TOTAL_SUBMISSION_DATA_DIR!),
      })),
      attached: sqlite
        .prepare(
          `SELECT f.title FROM application_requirements r JOIN files f ON f.id = r.file_id WHERE r.label = 'Artist statement'`,
        )
        .all()
        .map((r) => (r as { title: string }).title),
      jobs: (sqlite.prepare("SELECT title, starred FROM jobs ORDER BY title").all() as Array<{ title: string; starred: number }>),
      settings: {
        minScore: getSetting("jobs.min_score", "unset"),
        look: getSetting("ui.look", "unset"),
        llmBase: getSetting("llm.base_url", "unset"),
        digest: getSetting("jobs.last_digest_at", "unset"),
      },
    };
  });

  step("b:edit-note", () => {
    getSqlite().prepare("UPDATE research_notes SET body_md = 'revised on B', updated_at = ?").run(Date.now());
    getSqlite().prepare("UPDATE answer_bank SET body_md = 'Bio from B', updated_at = ? WHERE key = 'bio'").run(Date.now());
  });
  step("b:create-answer", () => {
    getSqlite()
      .prepare(
        `INSERT INTO answer_bank (id, key, label, body_md, variant, language, tags, created_at, updated_at)
         VALUES (?, 'intro', 'Intro', 'Intro typed on B', 'other', 'en', '[]', ?, ?)`,
      )
      .run(crypto.randomUUID(), Date.now() - 100_000, Date.now() - 100_000);
  });
  step("a:delete-file", () => {
    const file = getDb().select().from(schema.files).get()!;
    deleteFile(file.id);
  });

  const name = process.argv[process.argv.indexOf("--step") + 1];
  const result = STEPS[name]();
  closeDb();
  process.stdout.write(JSON.stringify(result ?? null));
}

/* ------------------------------------------------------------------ */
/* Orchestrator                                                        */
/* ------------------------------------------------------------------ */

function main() {
  const root = mkdtempSync(path.join(os.tmpdir(), "ts-sync-"));
  const dirs = { A: path.join(root, "A"), B: path.join(root, "B") };
  const shared = path.join(root, "shared");
  let failures = 0;

  const run = (mac: "A" | "B", name: string, extra: Record<string, string> = {}) => {
    const out = execFileSync(process.execPath, [...process.execArgv, process.argv[1], "--step", name], {
      env: { ...process.env, TOTAL_SUBMISSION_DATA_DIR: dirs[mac], SHARED: shared, ...extra },
      encoding: "utf8",
    });
    return JSON.parse(out.trim().split("\n").pop() || "null");
  };
  const check = (label: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
    if (!ok) failures += 1;
  };
  const syncAll = () => {
    run("A", "sync");
    run("B", "sync");
    run("A", "sync");
  };

  try {
    run("A", "setup");
    run("B", "setup");
    run("A", "a:create");
    run("B", "b:create");
    syncAll();

    check("one file per Mac in the shared folder", readdirSync(shared).filter((f) => f.endsWith(".json")).length === 2, readdirSync(shared));

    const a1 = run("A", "list");
    const b1 = run("B", "list");
    const titles = (list: { projects: Array<{ title: string }> }) => list.projects.map((p) => p.title).join(", ");
    check("A has every project once", titles(a1) === "B only, Same title, Shared film", titles(a1));
    check("B has every project once", titles(b1) === "B only, Same title, Shared film", titles(b1));
    check("submissions reached B", b1.submissions.join(",") === "Cork Film Festival,Galway Film Fleadh", b1.submissions);
    check(
      "application reached B with its funding call and project",
      b1.applications.length === 1 &&
        b1.applications[0].opportunity === "Smoke Bursary" &&
        b1.applications[0].project === "Shared film",
      b1.applications,
    );
    check("checklist reached B", b1.requirements.some((r: { label: string }) => r.label === "Artist statement"), b1.requirements);

    run("A", "a:focus");
    syncAll();
    const focusB = run("B", "focus-count");
    check("a Focus choice on A reached B, pointing at B's application", focusB.count === 1 && focusB.matchesApplication, focusB);
    syncAll();
    check("a second sync does not duplicate it", run("B", "focus-count").count === 1, run("B", "focus-count"));

    run("B", "b:edit");
    run("A", "a:edit-same");
    syncAll();
    run("B", "sync");
    const a2 = run("A", "list");
    const b2 = run("B", "list");
    const logline = (list: typeof a2, title: string) =>
      list.projects.find((p: { title: string }) => p.title === title)?.logline;
    check("B's edit reached A", logline(a2, "Shared film") === "edited on B", a2.projects);
    check("B's deletion reached A", a2.submissions.join(",") === "Galway Film Fleadh", a2.submissions);
    check("edit to a project both Macs created reached B", logline(b2, "Same title") === "edited on A", b2.projects);

    run("A", "answer", { ANSWER: "older answer from A" });
    execFileSync("sleep", ["0.05"]);
    run("B", "answer", { ANSWER: "newer answer from B" });
    syncAll();
    run("B", "sync");
    const a3 = run("A", "list");
    const b3 = run("B", "list");
    check("later edit wins on A", a3.requirements.map((r: { answer: string }) => r.answer).includes("newer answer from B"), a3.requirements);
    check("later edit wins on B", b3.requirements.map((r: { answer: string }) => r.answer).includes("newer answer from B"), b3.requirements);
    check("no duplicate checklist rows", a3.requirements.length === b3.requirements.length, [a3.requirements, b3.requirements]);

    // ---- version 2: notes, answers, files, jobs, preferences ----
    run("A", "a:extras");
    run("B", "b:create-answer"); // the same answer slot, made on B before it has heard from A
    syncAll();
    run("B", "sync");
    const bx = run("B", "extras");
    check("research note reached B, still pointing at its funding call", bx.notes.length === 1 && bx.notes[0].opportunity === "Smoke Bursary", bx.notes);
    check("answer bank entry reached B, and the slot made on both Macs is one", bx.answers.length === 2 && bx.answers[0].body === "Bio from A", bx.answers);
    check("attached file reached B with its bytes, in B's own folder", bx.files.length === 1 && bx.files[0].bytes === "hello from A" && bx.files[0].inOwnFolder, bx.files);
    check("the checklist row on B shows the attachment", bx.attached.join() === "script.txt", bx.attached);
    check("file bytes sit in the shared folder by hash", existsSync(path.join(shared, "files")) && readdirSync(path.join(shared, "files")).length === 1, readdirSync(shared));
    check("a starred job reached B, an ordinary scraped one did not", bx.jobs.length === 1 && bx.jobs[0].title === "Smoke job" && bx.jobs[0].starred === 1, bx.jobs);
    check("a preference reached B", bx.settings.minScore === "77" && bx.settings.look === "calm", bx.settings);
    check("the AI address and per-Mac bookkeeping stayed on A", bx.settings.llmBase === "unset" && bx.settings.digest === "unset", bx.settings);

    run("B", "b:edit-note");
    execFileSync("sleep", ["0.05"]);
    syncAll();
    run("B", "sync");
    const ax = run("A", "extras");
    check("B's note edit reached A", ax.notes[0].body === "revised on B", ax.notes);
    check("B's edit to the answer reached A", ax.answers.length === 2 && ax.answers[0].body === "Bio from B", ax.answers);
    check("both Macs agree on the shared slot", JSON.stringify(ax.answers) === JSON.stringify(run("B", "extras").answers), ax.answers);

    run("A", "a:delete-file");
    syncAll();
    run("B", "sync");
    const bx3 = run("B", "extras");
    check("deleting a file on A removes it, and its bytes, on B", bx3.files.length === 0, bx3.files);
    // A folder macOS or the file system refuses: a plain-words message, and the right help flag.
    {
      const icloud = path.join(os.homedir(), "Library/Mobile Documents/com~apple~CloudDocs/Total Submission Sync");
      const denied = describeFolderError(Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }), icloud);
      check("EACCES in iCloud Drive offers the permission steps", denied.permission && /iCloud Drive/.test(denied.message), denied);
      check("the message has no raw error code", !/EACCES|mkdir/.test(denied.message), denied.message);
      const full = describeFolderError(Object.assign(new Error("x"), { code: "ENOSPC" }), "/tmp/x");
      check("a full disk is not a permission problem", !full.permission && /room/.test(full.message), full);
      const asFile = path.join(root, "not-a-folder.txt");
      writeFileSync(asFile, "x");
      check("a file is refused as the sync folder", probeSyncFolder(asFile) !== null);
      check("a usable folder passes the probe", probeSyncFolder(path.join(root, "fresh-sync-folder")) === null);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  if (failures > 0) {
    console.error(`${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("sync smoke passed");
}

if (process.argv.includes("--step")) {
  void steps();
} else {
  main();
}
