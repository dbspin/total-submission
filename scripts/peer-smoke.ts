/**
 * Smoke test for the direct connection between two apps.
 *
 *   npx tsx scripts/peer-smoke.ts
 *
 * Two throwaway data folders play two people, each in its own process, finding
 * each other through the public Hyperswarm network, so it needs an internet
 * connection (it is therefore not part of `npm run check`). Checks: a wrong or
 * mangled code finds nobody; B joins A's project with the invite code; the code
 * is then used up; later, with no code, the two reconnect by their pair secret
 * and edits made while apart meet in the middle.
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
  const { getSetting, setSetting } = await import("../src/server/settings");
  const sql = getSqlite();
  const now = () => Date.now();
  const state = () => ({
    projects: sql.prepare(`SELECT title, logline FROM projects ORDER BY title`).all(),
    notes: sql.prepare(`SELECT id, body_md FROM research_notes ORDER BY id`).all(),
    open: (sql.prepare(`SELECT COUNT(*) AS n FROM shared_conflicts WHERE resolved_at IS NULL`).get() as { n: number }).n,
  });
  const until = async (test: () => boolean, ms: number) => {
    const end = Date.now() + ms;
    while (Date.now() < end && !test()) await wait(500);
    return test();
  };
  const spaceId = () => space.listSpaces()[0]?.id ?? "";

  step("name", () => setSetting("sync.device_name", process.env.WHO!));
  step("a:start", () => {
    const id = createProject({ title: "Joint film", format: "feature", logline: "first" });
    sql
      .prepare(`INSERT INTO research_notes (id, title, body_md, project_id, tags, pinned, created_at, updated_at) VALUES ('note-1', 'Budget', 'draft one', ?, '[]', 0, ?, ?)`)
      .run(id, now() - 5000, now() - 5000);
    const started = space.startSharingMailbox(id);
    const invite = peer.createInvite(spaceId());
    return { ok: started.ok, code: invite.code };
  });
  step("a:edit", () => {
    sql.prepare(`UPDATE projects SET logline = 'second, from A', updated_at = ? WHERE title = 'Joint film'`).run(now());
  });
  step("b:edit", () => {
    sql.prepare(`UPDATE research_notes SET body_md = 'cast found, from B', updated_at = ? WHERE id = 'note-1'`).run(now());
  });
  step("status", () => ({ invite: peer.inviteFor(spaceId()) !== null, paired: getSetting(`shared.peer_secret.${spaceId()}`, "") !== "", ...state() }));
  // A stays up (answering the code, then reconnecting by pair secret) until B's reply has arrived.
  step("a:serve", async () => {
    peer.peerTick();
    const got = await until(() => (sql.prepare(`SELECT body_md FROM research_notes WHERE id='note-1'`).get() as { body_md: string } | undefined)?.body_md === "cast found, from B" || process.env.UNTIL === "joined" && peer.peerStatus(spaceId()).lastExchangeAt !== null, 50_000);
    await wait(3000);
    const result = { got, paired: getSetting(`shared.peer_secret.${spaceId()}`, "") !== "", invite: peer.inviteFor(spaceId()) !== null, ...state() };
    await peer.stopPeer();
    return result;
  });
  step("b:join", async () => {
    const result = await peer.joinByCode(process.env.CODE!, Number(process.env.TIMEOUT ?? 25_000));
    await wait(3000);
    const out = { result: { ok: result.ok, joined: result.joined, message: result.message }, paired: space.listSpaces()[0] ? getSetting(`shared.peer_secret.${space.listSpaces()[0].id}`, "") !== "" : false, ...state() };
    await peer.stopPeer();
    return out;
  });
  // Later, no code: B reconnects by the pair secret and waits for A's edit to arrive.
  step("b:resume", async () => {
    peer.peerTick();
    const got = await until(() => (sql.prepare(`SELECT logline FROM projects WHERE title='Joint film'`).get() as { logline: string } | undefined)?.logline === "second, from A", 50_000);
    await wait(3000);
    const result = { got, ...state() };
    await peer.stopPeer();
    return result;
  });
  step("b:wrong-code", async () => {
    const result = await peer.joinByCode("TS-ABCD-EFGH-JKMN-PQRS-TVWX", 6000);
    await peer.stopPeer();
    return { ok: result.ok, message: result.message, bad: (await peer.joinByCode("nonsense", 100)).ok };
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
  let failures = 0;
  let CODE = "";

  const run = (mac: "A" | "B", name: string, extra: Record<string, string> = {}) =>
    new Promise<any>((resolve, reject) => {
      const child = spawn(process.execPath, [...process.execArgv, process.argv[1], "--step", name], {
        env: { ...process.env, TOTAL_SUBMISSION_DATA_DIR: dirs[mac], WHO: mac === "A" ? "Alex" : "Sam", CODE, ...extra },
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
    const started = await run("A", "a:start");
    CODE = started.code;
    check("A starts sharing and gets a code", started.ok === true && /^TS(-[0-9A-Z]{4}){5}$/.test(CODE), started);

    const wrong = await run("B", "b:wrong-code");
    check("a wrong code finds nobody, politely", wrong.ok === false && /Couldn't reach/.test(wrong.message), wrong);
    check("a mangled code is refused at once", wrong.bad === false);

    const [a1, b1] = await Promise.all([run("A", "a:serve", { UNTIL: "joined" }), run("B", "b:join")]);
    check("B joins A's project with the code", b1.result?.ok === true && b1.result?.joined === true, b1);
    check("the project and its note arrived", b1.projects?.length === 1 && b1.notes?.length === 1, b1);
    check("both sides now hold a pair secret", b1.paired === true && a1.paired === true, { a1, b1 });
    check("the code is used up", a1.invite === false, a1);

    // A used code opens nothing.
    const reuse = await run("B", "b:wrong-code");
    check("the used code doesn't work again", reuse.ok === false);

    await run("A", "a:edit");
    await run("B", "b:edit");
    const [a2, b2] = await Promise.all([run("A", "a:serve"), run("B", "b:resume")]);
    check("later, with no code, they reconnect and edits meet in the middle", a2.got === true && b2.got === true, { a2, b2 });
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
