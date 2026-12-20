/**
 * Smoke test for shared projects.
 *
 *   npx tsx scripts/shared-smoke.ts
 *
 * Two throwaway data folders play two people; one folder plays the shared
 * folder. Checks: starting to share and joining, that only the one project
 * travels, edits to different things merging quietly, an edit of the same thing
 * on both sides being held (nothing overwritten) until someone chooses, the
 * choice reaching the other person without a second question, a deletion
 * travelling, and a web link being refused with guidance. Invented data only.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

type Step = () => unknown;
const STEPS: Record<string, Step> = {};
const step = (name: string, fn: Step) => (STEPS[name] = fn);

async function steps() {
  const { getSqlite, closeDb } = await import("../src/server/db");
  const { createProject, addSubmission } = await import("../src/server/projects/service");
  const space = await import("../src/server/shared/space");

  const SPACE = process.env.SPACE!;
  const sql = getSqlite();
  const one = (query: string, ...args: unknown[]) => sql.prepare(query).get(...args) as Record<string, unknown> | undefined;
  const now = () => Date.now();

  step("a:create", () => {
    const id = createProject({ title: "Joint film", format: "feature", logline: "first" });
    createProject({ title: "Private novel", format: "novel", logline: "mine only" });
    addSubmission({ projectId: id, outlet: "Harbour Film Festival", kind: "festival", submittedAt: new Date("2026-10-01") });
    sql
      .prepare(`INSERT INTO research_notes (id, title, body_md, project_id, tags, pinned, created_at, updated_at) VALUES (?, 'Budget thoughts', 'draft one', ?, '[]', 0, ?, ?)`)
      .run("note-1", id, now() - 5000, now() - 5000);
    sql
      .prepare(`INSERT INTO research_notes (id, title, body_md, project_id, tags, pinned, created_at, updated_at) VALUES (?, 'Casting', 'to do', ?, '[]', 0, ?, ?)`)
      .run("note-2", id, now() - 5000, now() - 5000);
    return id;
  });
  step("a:share", () => space.startSharing((one(`SELECT id FROM projects WHERE title = 'Joint film'`) as { id: string }).id, SPACE));
  step("b:join", () => space.joinSpace(SPACE));
  step("b:join-link", () => {
    const r = space.joinSpace("https://www.icloud.com/iclouddrive/example");
    return { ok: r.ok, link: !!r.link, message: r.message };
  });
  step("b:join-again", () => space.joinSpace(`"${SPACE}"`).message);
  step("sync", () => space.syncAllSpaces());
  step("state", () => ({
    projects: sql.prepare(`SELECT title, logline FROM projects ORDER BY title`).all(),
    notes: sql.prepare(`SELECT id, body_md FROM research_notes ORDER BY id`).all(),
    subs: (one(`SELECT COUNT(*) AS n FROM project_submissions`) as { n: number }).n,
    open: (one(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE resolved_at IS NULL`) as { n: number }).n,
  }));

  step("a:edit-logline", () => {
    sql.prepare(`UPDATE projects SET logline = 'second, from A', updated_at = ? WHERE title = 'Joint film'`).run(now());
  });
  step("b:edit-note2", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'cast found, from B', updated_at = ? WHERE id = 'note-2'`).run(now());
  });
  step("a:edit-note1", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'A rewrote the budget', updated_at = ? WHERE id = 'note-1'`).run(now());
  });
  step("b:edit-note1", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'B rewrote the budget', updated_at = ? WHERE id = 'note-1'`).run(now() + 10);
  });
  // A later round: edit times a minute on, as real edits would be after the first choice was written.
  step("a:edit-note1-later", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'A again', updated_at = ? WHERE id = 'note-1'`).run(now() + 60_000);
  });
  step("b:edit-note1-later", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'B again', updated_at = ? WHERE id = 'note-1'`).run(now() + 60_010);
  });
  step("conflicts", () => {
    const sp = space.listSpaces()[0];
    return space.openConflicts(sp.id).map((c) => ({ id: c.id, label: c.label, fields: c.fields.map((f) => f.name), mine: c.fields[0]?.mine, theirs: c.fields[0]?.theirs }));
  });
  step("resolve-mine", () => {
    const sp = space.listSpaces()[0];
    const c = space.openConflicts(sp.id)[0];
    return space.resolveConflict(c.id, "mine").ok;
  });
  step("resolve-theirs", () => {
    const sp = space.listSpaces()[0];
    const c = space.openConflicts(sp.id)[0];
    return space.resolveConflict(c.id, "theirs").ok;
  });
  step("a:delete-sub", () => {
    sql.prepare(`DELETE FROM project_submissions`).run();
  });
  step("b:stop", () => {
    space.stopSharing((one(`SELECT id FROM projects WHERE title = 'Joint film'`) as { id: string }).id);
    return { spaces: space.listSpaces().length, project: !!one(`SELECT 1 FROM projects WHERE title = 'Joint film'`) };
  });

  const name = process.argv[process.argv.indexOf("--step") + 1];
  const result = STEPS[name]();
  closeDb();
  process.stdout.write(JSON.stringify(result ?? null));
}

function main() {
  const root = mkdtempSync(path.join(os.tmpdir(), "ts-shared-"));
  const dirs = { A: path.join(root, "A"), B: path.join(root, "B") };
  const folder = path.join(root, "space");
  let failures = 0;

  const run = (mac: "A" | "B", name: string) => {
    const out = execFileSync(process.execPath, [...process.execArgv, process.argv[1], "--step", name], {
      env: { ...process.env, TOTAL_SUBMISSION_DATA_DIR: dirs[mac], SPACE: folder },
      encoding: "utf8",
    });
    return JSON.parse(out.trim().split("\n").pop() || "null");
  };
  const check = (label: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
    if (!ok) failures += 1;
  };
  const settle = () => {
    run("A", "sync");
    run("B", "sync");
    run("A", "sync");
    run("B", "sync");
  };

  try {
    run("A", "a:create");
    const shared = run("A", "a:share");
    check("A starts sharing", shared.ok === true, shared);
    check("folder has a space file and A's member file", readdirSync(folder).includes("space.json") && readdirSync(folder).some((f) => f.startsWith("member-")), readdirSync(folder));

    const link = run("B", "b:join-link");
    check("a web link is not followed, and says what to do", link.ok === false && link.link === true && /web link/i.test(link.message), link);

    const joined = run("B", "b:join");
    check("B joins", joined.ok === true, joined);
    const b1 = run("B", "state");
    check("only the shared project arrived", b1.projects.length === 1 && b1.projects[0].title === "Joint film", b1.projects);
    check("its notes and submission arrived", b1.notes.length === 2 && b1.subs === 1, b1);
    check("joining twice is refused politely", /already joined/i.test(run("B", "b:join-again")));

    // Different things edited on each side: no questions.
    run("A", "a:edit-logline");
    run("B", "b:edit-note2");
    settle();
    const a2 = run("A", "state");
    const b2 = run("B", "state");
    check("edits to different things merge both ways", a2.projects[0].logline === "second, from A" && b2.projects[0].logline === "second, from A" && a2.notes[1].body_md === "cast found, from B" && b2.notes[1].body_md === "cast found, from B", { a2, b2 });
    check("and nothing was held", a2.open === 0 && b2.open === 0, { a2, b2 });

    // The same note edited on both sides.
    run("A", "a:edit-note1");
    run("B", "b:edit-note1");
    run("A", "sync");
    run("B", "sync");
    run("A", "sync");
    const a3 = run("A", "state");
    const b3 = run("B", "state");
    check("a clash is held on both sides", a3.open === 1 && b3.open === 1, { a3, b3 });
    check("neither copy was overwritten", a3.notes[0].body_md === "A rewrote the budget" && b3.notes[0].body_md === "B rewrote the budget", { a3, b3 });
    const c = run("B", "conflicts");
    check("the clash names the note and the differing field", c.length === 1 && c[0].label === "Budget thoughts" && c[0].fields.includes("body_md"), c);

    // B keeps theirs: A follows without being asked again.
    check("B keeps its version", run("B", "resolve-mine") === true);
    settle();
    const a4 = run("A", "state");
    const b4 = run("B", "state");
    check("A follows B's choice, and nothing is left open", a4.notes[0].body_md === "B rewrote the budget" && b4.notes[0].body_md === "B rewrote the budget" && a4.open === 0 && b4.open === 0, { a4, b4 });

    // Another clash, settled the other way.
    run("A", "a:edit-note1-later");
    run("B", "b:edit-note1-later");
    run("A", "sync");
    run("B", "sync");
    run("A", "sync");
    check("a second clash is held again", run("A", "state").open === 1 && run("B", "state").open === 1);
    check("A uses B's version", run("A", "resolve-theirs") === true);
    settle();
    const a5 = run("A", "state");
    const b5 = run("B", "state");
    check("both end on the same text with nothing open", a5.notes[0].body_md === b5.notes[0].body_md && a5.open === 0 && b5.open === 0, { a5, b5 });

    // Deletion.
    run("A", "a:delete-sub");
    settle();
    check("a deletion travels", run("B", "state").subs === 0);
    check("A's private project never reached B", run("B", "state").projects.every((p: { title: string }) => p.title !== "Private novel"));

    const stopped = run("B", "b:stop");
    check("stopping sharing keeps the project", stopped.spaces === 0 && stopped.project === true, stopped);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }

  if (failures > 0) {
    console.error(`${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("shared smoke passed");
}

if (process.argv.includes("--step")) {
  void steps();
} else {
  main();
}
