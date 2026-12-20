/**
 * Smoke test for app-owned mailbox spaces (sharing with no iCloud or Dropbox folder).
 *
 *   npx tsx scripts/mailbox-smoke.ts
 *
 * Two throwaway data folders play two people. Each space lives in a mailbox the
 * app owns inside its own data folder; this script plays the transport by copying
 * the files between the two mailboxes. Checks: starting without a folder, joining
 * from copied files, edits to different things merging, an edit to the same thing
 * being held until someone chooses, the choice following across. Invented data only.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

type Step = () => unknown;
const STEPS: Record<string, Step> = {};
const step = (name: string, fn: Step) => (STEPS[name] = fn);

async function steps() {
  const { getSqlite, closeDb } = await import("../src/server/db");
  const { createProject } = await import("../src/server/projects/service");
  const space = await import("../src/server/shared/space");
  const { deviceIdentity } = await import("../src/server/sync/engine");
  const { setSetting } = await import("../src/server/settings");
  const sql = getSqlite();
  const now = () => Date.now();

  step("name", () => setSetting("sync.device_name", process.env.WHO!));
  step("who", () => deviceIdentity().id);
  step("a:start", () => {
    const id = createProject({ title: "Joint film", format: "feature", logline: "first" });
    createProject({ title: "Private novel", format: "novel" });
    sql
      .prepare(`INSERT INTO research_notes (id, title, body_md, project_id, tags, pinned, created_at, updated_at) VALUES ('note-1', 'Budget', 'draft one', ?, '[]', 0, ?, ?)`)
      .run(id, now() - 5000, now() - 5000);
    const started = space.startSharingMailbox(id);
    const sp = space.listSpaces()[0];
    return { ...started, spaceId: sp?.id, projectId: id, mailbox: sp ? space.isMailbox(sp) : false, folder: sp?.folder };
  });
  step("b:adopt", () => {
    const id = process.env.SPACEID!;
    return space.adoptSpace(space.mailboxFolder(id), { id, kind: "project", projectId: process.env.PROJECTID!, name: "Joint film" });
  });
  step("sync", () => space.syncAllSpaces());
  step("state", () => ({
    projects: sql.prepare(`SELECT title, logline FROM projects ORDER BY title`).all(),
    notes: sql.prepare(`SELECT id, body_md FROM research_notes ORDER BY id`).all(),
    open: (sql.prepare(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE resolved_at IS NULL`).get() as { n: number }).n,
  }));
  step("a:edit-logline", () => {
    sql.prepare(`UPDATE projects SET logline = 'second, from A', updated_at = ? WHERE title = 'Joint film'`).run(now());
  });
  step("a:edit-note", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'A rewrote it', updated_at = ? WHERE id = 'note-1'`).run(now());
  });
  step("b:edit-note", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'B rewrote it', updated_at = ? WHERE id = 'note-1'`).run(now() + 10);
  });
  step("resolve-mine", () => {
    const sp = space.listSpaces()[0];
    const c = space.openConflicts(sp.id)[0];
    return space.resolveConflict(c.id, "mine").ok;
  });
  step("b:start-again", () => space.startSharingMailbox(process.env.PROJECTID!).message);

  const name = process.argv[process.argv.indexOf("--step") + 1];
  const result = STEPS[name]();
  closeDb();
  process.stdout.write(JSON.stringify(result ?? null));
}

function main() {
  const root = mkdtempSync(path.join(os.tmpdir(), "ts-mailbox-"));
  const dirs = { A: path.join(root, "A"), B: path.join(root, "B") };
  let failures = 0;
  let SPACEID = "";
  let PROJECTID = "";

  const run = (mac: "A" | "B", name: string) => {
    const out = execFileSync(process.execPath, [...process.execArgv, process.argv[1], "--step", name], {
      env: { ...process.env, TOTAL_SUBMISSION_DATA_DIR: dirs[mac], WHO: mac === "A" ? "Alex" : "Sam", SPACEID, PROJECTID },
      encoding: "utf8",
    });
    return JSON.parse(out.trim().split("\n").pop() || "null");
  };
  const check = (label: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
    if (!ok) failures += 1;
  };
  const mailbox = (mac: "A" | "B") => path.join(dirs[mac], "shared", SPACEID);
  const ids: Record<string, string> = {};
  /** The transport: copy what `from` wrote into `to`'s mailbox, never touching `to`'s own member file. */
  const carry = (from: "A" | "B", to: "A" | "B") => {
    const dest = mailbox(to);
    for (const entry of readdirSync(mailbox(from))) {
      if (entry === `member-${ids[to]}.json`) continue;
      if (entry.startsWith("member-") || entry === "space.json" || entry === "files") {
        cpSync(path.join(mailbox(from), entry), path.join(dest, entry), { recursive: true });
      }
    }
  };
  const settle = () => {
    run("A", "sync");
    carry("A", "B");
    run("B", "sync");
    carry("B", "A");
    run("A", "sync");
  };

  try {
    run("A", "name");
    run("B", "name");
    const started = run("A", "a:start");
    SPACEID = started.spaceId;
    PROJECTID = started.projectId;
    check("A starts sharing with no folder chosen", started.ok === true && !!SPACEID, started);
    check("the space lives in a mailbox the app owns", started.mailbox === true && existsSync(mailbox("A")), started);
    check("the mailbox has the space file and A's member file", ["space.json"].every((f) => readdirSync(mailbox("A")).includes(f)) && readdirSync(mailbox("A")).some((f) => f.startsWith("member-")), readdirSync(mailbox("A")));
    check("starting again is refused", /already shared/i.test(run("A", "b:start-again")));
    ids.A = run("A", "who");
    ids.B = run("B", "who");

    // The transport brings A's files to B, who has never seen the space.
    cpSync(mailbox("A"), mailbox("B"), { recursive: true });
    const joined = run("B", "b:adopt");
    check("B joins from the copied files", joined.ok === true, joined);
    const b1 = run("B", "state");
    check("only the shared project arrived, with its note", b1.projects.length === 1 && b1.projects[0].title === "Joint film" && b1.notes.length === 1, b1);

    run("A", "a:edit-logline");
    settle();
    check("an edit reaches the other side", run("B", "state").projects[0].logline === "second, from A");

    run("A", "a:edit-note");
    run("B", "b:edit-note");
    settle();
    const a = run("A", "state");
    const b = run("B", "state");
    check("the same note edited on both sides is held, not overwritten", a.open === 1 && b.open === 1 && a.notes[0].body_md === "A rewrote it" && b.notes[0].body_md === "B rewrote it", { a, b });
    run("A", "resolve-mine");
    settle();
    check("A's choice reaches B without a second question", run("B", "state").notes[0].body_md === "A rewrote it" && run("B", "state").open === 0, run("B", "state"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  console.log(failures === 0 ? "\nall mailbox checks passed" : `\n${failures} failed`);
  process.exit(failures === 0 ? 0 : 1);
}

if (process.argv.includes("--step")) await steps();
else main();
