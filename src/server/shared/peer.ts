import { createHash } from "node:crypto";

import Hyperswarm from "hyperswarm";

import { acceptUpdate, buildUpdate } from "./update-file";

/**
 * Direct sync between two copies of the app, no server of ours in between.
 *
 * Both sides join a topic derived from a shared secret (the invite code, in the
 * finished design) on the Hyperswarm network: a public DHT that helps two
 * computers find each other and punch through their routers, after which they
 * talk directly over an encrypted connection. What travels is exactly the
 * update file (`update-file.ts`), so the merge, the clash questions and the
 * Activity log are the same as for every other way of carrying a shared space.
 *
 * The protocol is "send mine, take yours in, send mine again if taking yours
 * in changed it", with each message a 4-byte length and then an update file.
 * It settles in at most a few messages.
 *
 * This is the transport spike: `serveSpace` and `joinWithSecret` are what the
 * Share and Join screens will call. Pairing (a one-time code that swaps keys,
 * then reconnecting by key) and background reconnecting are the next change.
 */

const MAX_MESSAGE = 90 * 1024 * 1024;

export type PeerEvent =
  | { type: "connected" }
  | { type: "took-in"; ok: boolean; message: string; spaceId?: string; joined?: boolean; href?: string }
  | { type: "sent"; spaceId: string; bytes: number }
  | { type: "closed" };

export type PeerSession = {
  /** Resolves once the first update from the other side has been taken in (or failed), or rejects on timeout. */
  firstExchange: Promise<Extract<PeerEvent, { type: "took-in" }>>;
  close(): Promise<void>;
};

const topicFor = (secret: string): Buffer =>
  createHash("sha256").update(`total-submission/peer/v1/${secret}`).digest();

function frame(bytes: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(bytes.length);
  return Buffer.concat([head, bytes]);
}

/** Collects length-prefixed messages out of a byte stream. */
function reader(onMessage: (bytes: Buffer) => void, onBad: () => void) {
  let buffer = Buffer.alloc(0);
  return (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 4) return;
      const size = buffer.readUInt32BE(0);
      if (size > MAX_MESSAGE) return onBad();
      if (buffer.length < 4 + size) return;
      const message = buffer.subarray(4, 4 + size);
      buffer = buffer.subarray(4 + size);
      onMessage(Buffer.from(message));
    }
  };
}

function start(secret: string, spaceIds: string[], onEvent: (event: PeerEvent) => void, timeoutMs: number): PeerSession {
  const swarm = new Hyperswarm();
  const sent = new Map<string, string>(); // space -> hash of the last update sent on this connection
  let resolveFirst!: (event: Extract<PeerEvent, { type: "took-in" }>) => void;
  let rejectFirst!: (error: Error) => void;
  const firstExchange = new Promise<Extract<PeerEvent, { type: "took-in" }>>((resolve, reject) => {
    resolveFirst = resolve;
    rejectFirst = reject;
  });
  const timer = setTimeout(() => rejectFirst(new Error("Nobody answered. Is the other person's app open and online?")), timeoutMs);
  let done = false;

  swarm.on("connection", (conn: NodeJS.ReadWriteStream & { destroy(): void; on(event: string, fn: (...args: never[]) => void): void }) => {
    const known = new Set(spaceIds);
    onEvent({ type: "connected" });

    const send = (spaceId: string) => {
      const built = buildUpdate(spaceId);
      if (!built.ok) return;
      const hash = createHash("sha256").update(built.bytes).digest("hex");
      if (sent.get(spaceId) === hash) return;
      sent.set(spaceId, hash);
      conn.write(frame(built.bytes));
      onEvent({ type: "sent", spaceId, bytes: built.bytes.length });
    };

    for (const id of known) send(id);

    conn.on(
      "data",
      reader(
        (bytes) => {
          const result = acceptUpdate(bytes);
          const event = { type: "took-in" as const, ok: result.ok, message: result.message, spaceId: result.spaceId, joined: result.joined, href: result.href };
          onEvent(event);
          if (result.ok && result.spaceId) {
            known.add(result.spaceId);
            send(result.spaceId); // joining or merging may have changed what to send back
          }
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolveFirst(event);
          }
        },
        () => conn.destroy(),
      ) as never,
    );
    conn.on("error", (() => undefined) as never);
    conn.on("close", (() => onEvent({ type: "closed" })) as never);
  });

  swarm.join(topicFor(secret), { server: true, client: true });
  return {
    firstExchange,
    async close() {
      clearTimeout(timer);
      await swarm.destroy();
    },
  };
}

/** Offer a space to whoever turns up with the same secret, and keep it in step with them. */
export function serveSpace(spaceId: string, secret: string, onEvent: (event: PeerEvent) => void = () => undefined, timeoutMs = 60_000): PeerSession {
  return start(secret, [spaceId], onEvent, timeoutMs);
}

/** Look for whoever is offering a space under this secret and join it (or merge with the one already here). */
export function joinWithSecret(secret: string, onEvent: (event: PeerEvent) => void = () => undefined, timeoutMs = 60_000): PeerSession {
  return start(secret, [], onEvent, timeoutMs);
}
