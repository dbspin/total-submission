import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import Hyperswarm from "hyperswarm";

import { getSetting, setSetting } from "../settings";
import { listSpaces, spaceById } from "./space";
import { acceptUpdate, buildUpdate, updateSpaceId, type AcceptResult } from "./update-file";

/**
 * Direct sync between two copies of the app, with no server of ours.
 *
 * Finding each other: both apps join a topic on the public Hyperswarm network
 * (a DHT that helps two computers find one another and punch through their
 * routers), after which they talk directly over an encrypted connection.
 *
 * Who may connect: nobody is let in on the topic alone. Each side proves it
 * knows a secret (an HMAC over two fresh numbers, so nothing replayable is
 * sent). Two kinds of secret:
 *   - an **invite code**, made when someone shares: single use, expires after a
 *     day. The person who shared answers a proven code by handing over a new
 *     long **pair secret** for that one space, then deletes the code.
 *   - the **pair secret**, kept on each Mac for the life of the sharing. It is
 *     the only way back in, so reconnecting needs no code.
 * Stopping sharing forgets the pair secret, which closes the door.
 *
 * What travels: update files (`update-file.ts`), so the merge, the clash
 * questions and Activity are the same as for every other transport. A file for a
 * space the proven secret does not cover is refused before it is opened.
 *
 * The DHT is only used while something is shared by code: with no pair secret
 * and no open invite the app joins nothing.
 */

const INVITE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const MAX_MESSAGE = 90 * 1024 * 1024;
const T_HELLO = 1;
const T_AUTH = 2;
const T_GRANT = 3;
const T_UPDATE = 4;

const inviteKey = (spaceId: string) => `shared.invite_secret.${spaceId}`;
const pairKey = (spaceId: string) => `shared.peer_secret.${spaceId}`;

/* ------------------------------------------------------------------ */
/* Invite codes                                                        */
/* ------------------------------------------------------------------ */

export function makeCode(): string {
  const bytes = randomBytes(20);
  let text = "";
  for (let i = 0; i < 20; i++) text += ALPHABET[bytes[i] % 32];
  return `TS-${text.slice(0, 4)}-${text.slice(4, 8)}-${text.slice(8, 12)}-${text.slice(12, 16)}-${text.slice(16, 20)}`;
}

/** What people paste: any case, spaces or dashes optional, O and I read as 0 and 1. Null if it can't be a code. */
export function normaliseCode(raw: string): string | null {
  let text = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (text.startsWith("TS")) text = text.slice(2);
  text = text.replace(/O/g, "0").replace(/[IL]/g, "1");
  return text.length === 20 && [...text].every((ch) => ALPHABET.includes(ch)) ? text : null;
}

const hash = (...parts: string[]) => createHash("sha256").update(parts.join("\u0000")).digest();

type Secret = { kind: "invite" | "pair"; value: string; spaceId?: string; topic: Buffer; macKey: Buffer; id: string };

function secretOf(kind: "invite" | "pair", value: string, spaceId?: string): Secret {
  const topic = hash("total-submission/topic/v1", kind, value);
  return { kind, value, spaceId, topic, macKey: hash("total-submission/mac/v1", kind, value), id: topic.toString("hex") };
}

/** The open invite for a space, if any (and not expired). */
export function inviteFor(spaceId: string): { code: string; expiresAt: number } | null {
  try {
    const stored = JSON.parse(getSetting(inviteKey(spaceId), "")) as { code?: string; expiresAt?: number };
    if (stored.code && stored.expiresAt && stored.expiresAt > Date.now()) return { code: stored.code, expiresAt: stored.expiresAt };
  } catch {
    // none
  }
  return null;
}

/** A fresh single-use code for this space, replacing any earlier one. */
export function createInvite(spaceId: string): { code: string; expiresAt: number } {
  const invite = { code: makeCode(), expiresAt: Date.now() + INVITE_LIFETIME_MS };
  setSetting(inviteKey(spaceId), JSON.stringify(invite));
  peerTick();
  return invite;
}

export function cancelInvite(spaceId: string): void {
  setSetting(inviteKey(spaceId), "");
  peerTick();
}

function pairSecretFor(spaceId: string): string {
  return getSetting(pairKey(spaceId), "");
}

/* ------------------------------------------------------------------ */
/* Connections                                                         */
/* ------------------------------------------------------------------ */

type Raw = NodeJS.ReadWriteStream & { destroy(): void; on(event: string, fn: (...args: never[]) => void): void };

type Conn = {
  raw: Raw;
  mine: Buffer;
  theirs: Buffer | null;
  secret: Secret | null;
  /** The one space this connection may carry. */
  spaceId: string | null;
  sent: string;
  closed: boolean;
  /** The secrets this side offered proof for, fixed when their hello arrived. */
  candidates: Secret[] | null;
  /** On the joining side: what the other side handed over, kept once their project is really here. */
  granted: { spaceId: string; pair: string } | null;
};

type Manager = {
  swarm: Hyperswarm | null;
  topics: Map<string, { secret: Secret; leave: () => void }>;
  conns: Set<Conn>;
  /** Codes being tried by `joinByCode` on this Mac. */
  joining: Map<string, { secret: Secret; done: (result: AcceptResult) => void }>;
  lastExchange: Map<string, { at: number; who: string }>;
};

const g = globalThis as unknown as { __tsPeerManager?: Manager };
function manager(): Manager {
  return (g.__tsPeerManager ??= { swarm: null, topics: new Map(), conns: new Set(), joining: new Map(), lastExchange: new Map() });
}

function frame(type: number, payload: Buffer): Buffer {
  const head = Buffer.alloc(5);
  head.writeUInt32BE(payload.length + 1);
  head[4] = type;
  return Buffer.concat([head, payload]);
}

function mac(secret: Secret, from: Buffer, to: Buffer): string {
  return createHmac("sha256", secret.macKey).update("auth").update(from).update(to).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Every secret this Mac currently answers to. */
function wanted(): Secret[] {
  const m = manager();
  const list: Secret[] = [];
  for (const space of listSpaces()) {
    const pair = pairSecretFor(space.id);
    if (pair) list.push(secretOf("pair", pair, space.id));
    const invite = inviteFor(space.id);
    if (invite) list.push(secretOf("invite", normaliseCode(invite.code) ?? invite.code, space.id));
  }
  for (const attempt of m.joining.values()) list.push(attempt.secret);
  return list;
}

function pushUpdate(conn: Conn): void {
  if (conn.closed || !conn.spaceId || !conn.secret) return;
  const built = buildUpdate(conn.spaceId);
  if (!built.ok) return;
  const digest = createHash("sha256").update(built.bytes).digest("hex");
  if (conn.sent === digest) return;
  conn.sent = digest;
  conn.raw.write(frame(T_UPDATE, built.bytes));
}

function onAuthenticated(conn: Conn): void {
  const secret = conn.secret!;
  if (secret.kind === "pair") {
    conn.spaceId = secret.spaceId!;
    pushUpdate(conn);
    return;
  }
  // An invite. The side that made it (it knows the space) answers with the pair secret.
  if (!secret.spaceId) return; // the joining side waits for the grant
  const space = spaceById(secret.spaceId);
  const invite = inviteFor(secret.spaceId);
  if (!space || !invite) return conn.raw.destroy();
  let pair = pairSecretFor(space.id);
  if (!pair) {
    pair = randomBytes(32).toString("hex");
    setSetting(pairKey(space.id), pair);
  }
  conn.raw.write(frame(T_GRANT, Buffer.from(JSON.stringify({ spaceId: space.id, pair }))));
  setSetting(inviteKey(space.id), ""); // single use
  conn.spaceId = space.id;
  pushUpdate(conn);
  setTimeout(peerTick, 0);
}

function onMessage(conn: Conn, type: number, payload: Buffer): void {
  const m = manager();
  if (type === T_HELLO) {
    conn.theirs = payload;
    const candidates = wanted();
    const macs = candidates.map((secret) => mac(secret, conn.mine, conn.theirs!));
    conn.raw.write(frame(T_AUTH, Buffer.from(JSON.stringify(macs))));
    conn.candidates = candidates;
    return;
  }
  if (type === T_AUTH) {
    if (!conn.theirs) return conn.raw.destroy();
    let offered: string[];
    try {
      offered = JSON.parse(payload.toString("utf8")) as string[];
    } catch {
      return conn.raw.destroy();
    }
    const candidates = conn.candidates ?? wanted();
    const match = candidates.find((secret) => offered.some((theirs) => typeof theirs === "string" && safeEqual(theirs, mac(secret, conn.theirs!, conn.mine))));
    if (!match) return conn.raw.destroy();
    conn.secret = match;
    onAuthenticated(conn);
    return;
  }
  if (!conn.secret) return conn.raw.destroy(); // nothing before proof
  if (type === T_GRANT) {
    if (conn.secret.kind !== "invite" || conn.secret.spaceId) return conn.raw.destroy();
    try {
      const grant = JSON.parse(payload.toString("utf8")) as { spaceId?: string; pair?: string };
      if (!grant.spaceId || !/^[0-9a-f-]{36}$/.test(grant.spaceId) || !grant.pair || !/^[0-9a-f]{64}$/.test(grant.pair)) return conn.raw.destroy();
      conn.spaceId = grant.spaceId;
      conn.granted = { spaceId: grant.spaceId, pair: grant.pair };
    } catch {
      conn.raw.destroy();
    }
    return;
  }
  if (type === T_UPDATE) {
    const spaceId = updateSpaceId(payload);
    if (!spaceId || !conn.spaceId || spaceId !== conn.spaceId) return conn.raw.destroy();
    const result = acceptUpdate(payload);
    const granted = conn.granted;
    if (result.ok && granted && result.spaceId === granted.spaceId) {
      setSetting(pairKey(granted.spaceId), granted.pair); // only once the space is really here
      for (const attempt of [...m.joining.values()]) {
        if (attempt.secret.id === conn.secret.id) attempt.done(result);
      }
      setTimeout(peerTick, 0);
    }
    if (result.ok) m.lastExchange.set(spaceId, { at: Date.now(), who: "the other person" });
    pushUpdate(conn); // taking theirs in may have changed what to send back
  }
}

function attach(raw: Raw): void {
  const m = manager();
  const conn: Conn = { raw, mine: randomBytes(16), theirs: null, secret: null, spaceId: null, sent: "", closed: false, candidates: null, granted: null };
  m.conns.add(conn);
  let buffer = Buffer.alloc(0);
  raw.on("data", ((chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 5) return;
      const size = buffer.readUInt32BE(0);
      if (size < 1 || size > MAX_MESSAGE) return raw.destroy();
      if (buffer.length < 4 + size) return;
      const type = buffer[4];
      const payload = Buffer.from(buffer.subarray(5, 4 + size));
      buffer = buffer.subarray(4 + size);
      try {
        onMessage(conn, type, payload);
      } catch {
        raw.destroy();
        return;
      }
    }
  }) as never);
  raw.on("error", (() => undefined) as never);
  raw.on("close", (() => {
    conn.closed = true;
    m.conns.delete(conn);
  }) as never);
  raw.write(frame(T_HELLO, conn.mine));
}

/* ------------------------------------------------------------------ */
/* The manager                                                         */
/* ------------------------------------------------------------------ */

/**
 * Brings the connections in line with what is shared right now: joins the
 * topic of every pair secret and open invite, leaves the ones that are gone
 * (closing connections that used them), pushes any new changes to everyone
 * connected, and leaves the network entirely when there is nothing to do.
 * Cheap enough to call every minute.
 */
export function peerTick(): void {
  const m = manager();
  const secrets = new Map(wanted().map((secret) => [secret.id, secret]));

  for (const [id, entry] of m.topics) {
    if (secrets.has(id)) continue;
    entry.leave();
    m.topics.delete(id);
    // Only pair connections end with their topic: an invite connection may still be
    // carrying the other person's reply, and ends when the sharing does.
    for (const conn of m.conns) if (conn.secret?.kind === "pair" && conn.secret.id === id) conn.raw.destroy();
  }
  for (const conn of m.conns) {
    if (conn.spaceId && (!spaceById(conn.spaceId) || (!pairSecretFor(conn.spaceId) && conn.secret?.kind === "pair"))) conn.raw.destroy();
  }
  if (secrets.size === 0 && m.conns.size === 0) {
    if (m.swarm) {
      const swarm = m.swarm;
      m.swarm = null;
      void swarm.destroy().catch(() => undefined);
    }
    return;
  }
  if (!m.swarm) {
    m.swarm = new Hyperswarm();
    m.swarm.on("connection", (raw) => attach(raw as Raw));
  }
  for (const [id, secret] of secrets) {
    if (m.topics.has(id)) continue;
    const swarm = m.swarm;
    const discovery = swarm.join(secret.topic, { server: true, client: true });
    m.topics.set(id, {
      secret,
      leave: () => {
        void swarm.leave(secret.topic);
        void (discovery as unknown as { destroy?: () => Promise<void> }).destroy?.();
      },
    });
  }
  for (const conn of m.conns) pushUpdate(conn);
}

export type PeerStatus = {
  paired: boolean;
  inviteOpen: boolean;
  connected: number;
  lastExchangeAt: number | null;
};

export function peerStatus(spaceId: string): PeerStatus {
  const m = manager();
  let connected = 0;
  for (const conn of m.conns) if (conn.spaceId === spaceId && conn.secret) connected += 1;
  return {
    paired: pairSecretFor(spaceId) !== "",
    inviteOpen: inviteFor(spaceId) !== null,
    connected,
    lastExchangeAt: m.lastExchange.get(spaceId)?.at ?? null,
  };
}

/**
 * Joins what someone shared, from the code they sent. Waits for them to answer
 * (their app has to be open and online), takes in their project, and keeps the
 * pairing so the two apps reconnect by themselves afterwards.
 */
export function joinByCode(raw: string, timeoutMs = 40_000): Promise<AcceptResult> {
  const code = normaliseCode(raw);
  if (!code) return Promise.resolve({ ok: false, message: "That doesn't look like a code. It is TS- followed by 20 letters and numbers." });
  const m = manager();
  const secret = secretOf("invite", code);
  if (m.joining.has(secret.id)) return Promise.resolve({ ok: false, message: "Already trying that code." });
  return new Promise((resolve) => {
    const finish = (result: AcceptResult) => {
      if (result.ok) result = { ...result, message: result.message.replace(/'s update\.$/, ".") };
      clearTimeout(timer);
      m.joining.delete(secret.id);
      peerTick();
      resolve(result);
    };
    const timer = setTimeout(
      () => finish({ ok: false, message: "Couldn't reach them. Their app needs to be open and online, and the code must be unused and under a day old. Try again in a minute." }),
      timeoutMs,
    );
    m.joining.set(secret.id, { secret, done: finish });
    peerTick();
  });
}

/** Closes every connection and leaves the network. For tests and shutdown. */
export async function stopPeer(): Promise<void> {
  const m = manager();
  for (const entry of m.topics.values()) entry.leave();
  m.topics.clear();
  m.joining.clear();
  for (const conn of m.conns) conn.raw.destroy();
  if (m.swarm) {
    const swarm = m.swarm;
    m.swarm = null;
    await swarm.destroy().catch(() => undefined);
  }
}
