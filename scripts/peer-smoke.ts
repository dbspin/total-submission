/**
 * Smoke test for the direct connection between two apps.
 *
 *   npx tsx scripts/peer-smoke.ts
 *
 * Two throwaway data folders play two people, each in its own process, finding
 * each other through the public Hyperswarm network from a shared secret, so it
 * needs an internet connection (it is therefore not part of `npm run check`).
 * Checks: B joins A's project over the connection, then edits made on both
 * sides while apart meet in the middle on the next connection.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

type Step = () => Promise<unknown> | unknown;
const STEPS: Record<string, Step> = {};
const step = (name: string, fn: Step) => (STEPS[name] = fn);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function steps() {
  const { getSqlite, closeDb } = await import("../src/server/db");
  const { createProject } = await import("../src/server/projects/service");
  const space = await import("../src/server/shared/space");
  const peer = await import("../src/server/shared/peer");
  const { setSetting } = await import("../src/server/settings");
  const sql = getSqlite();
  const now = () => Date.now();
  const secret = process.env.SECRET!;
  const state = () => ({
    projects: sql.prepare(`SELECT title, logline FROM projects ORDER BY title`).all(),
    notes: sql.prepare(`SELECT id, body_md FROM research_notes ORDER BY id`).all(),
    open: (sql.prepare(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE resolved_at IS NULL`).get() as { n: number }).n,
  });

  step("name", () => setSetting("sync.device_name", process.env.WHO!));
  step("a:start", () => {
    const id = createProject({ title: "Joint film", format: "feature", logline: "first" });
    sql
      .prepare(`INSERT INTO research_notes (id, title, body_md, project_id, tags, pinned, created_at, updated_at) VALUES ('note-1', 'Budget', 'draft one', ?, '[]', 0, ?, ?)`)
      .run(id, now() - 5000, now() - 5000);
    return space.startSharingMailbox(id).ok;
  });
  step("a:edit", () => {
    sql.prepare(`UPDATE projects SET logline = 'second, from A', updated_at = ? WHERE title = 'Joint film'`).run(now());
  });
  step("b:edit", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'cast found, from B', updated_at = ? WHERE id = 'note-1'`).run(now());
  });
  step("state", () => state());
  // Long-lived: offer A's space, wait for B to answer, give the return legs a moment.
  step("a:serve", async () => {
    const events: string[] = [];
    const session = peer.serveSpace(space.listSpaces()[0].id, secret, (e) => events.push(e.type), 45_000);
    const first = await session.firstExchange.catch((e: Error) => ({ ok: false, message: e.message }));
    await wait(2500);
    await session.close();
    return { first, events, ...state() };
  });
  step("b:join", async () => {
    const events: string[] = [];
    const session = peer.joinWithSecret(secret, (e) => events.push(e.type), 45_000);
    const first = await session.firstExchange.catch((e: Error) => ({ ok: false, message: e.message }));
    await wait(2500);
    await session.close();
    return { first, events, ...state() };
  });

  const name = process.argv[process.argv.indexOf("--step") + 1];
  const result = await STEPS[name]();
  closeDb();
  process.stdout.write(JSON.stringify(result ?? null));
  process.exit(0);
}

async function main() {
  const root = mkdtempSync(path.join(os.tmpdir(), "ts-peer-"));
  const dirs = { A: path.join(root, "A"), B: path.join(root, "B") };
  const secret = `smoke-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let failures = 0;

  const run = (mac: "A" | "B", name: string) =>
    new Promise<any>((resolve, reject) => {
      const child = spawn(process.execPath, [...process.execArgv, process.argv[1], "--step", name], {
        env: { ...process.env, TOTAL_SUBMISSION_DATA_DIR: dirs[mac], WHO: mac === "A" ? "Alex" : "Sam", SECRET: secret },
      });
      let out = "";
      let err = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (err += d));
      child.on("close", (code) => (code === 0 ? resolve(JSON.parse(out.trim().split("\n").pop() || "null")) : reject(new Error(err || `exit ${code}`))));
    });
  const check = (label: string, ok: boolean, detail?: unknown) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
    if (!ok) failures += 1;
  };

  try {
    await run("A", "name");
    await run("B", "name");
    check("A starts sharing with no folder", (await run("A", "a:start")) === true);

    const [a1, b1] = await Promise.all([run("A", "a:serve"), run("B", "b:join")]);
    check("B found A and joined the project over the connection", b1.first?.ok === true && b1.first?.joined === true, b1);
    check("the project and its note arrived", b1.projects?.length === 1 && b1.notes?.length === 1, b1);
    check("A took B's reply in", a1.first?.ok === true, a1);

    await run("A", "a:edit");
    await run("B", "b:edit");
    const [a2, b2] = await Promise.all([run("A", "a:serve"), run("B", "b:join")]);
    check("edits made while apart meet in the middle", a2.notes?.[0]?.body_md === "cast found, from B" && b2.projects?.[0]?.logline === "second, from A", { a2, b2 });
    check("nothing was held", a2.open === 0 && b2.open === 0, { a2, b2 });
  } catch (error) {
    check("the connection test ran", false, String(error));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  console.log(failures === 0 ? "\nall peer checks passed" : `\n${failures} failed`);
  process.exit(failures === 0 ? 0 : 1);
}

if (process.argv.includes("--step")) await steps();
else await main();
