import { fetchDocument } from "./http";

/**
 * robots.txt, honoured before every listing fetch.
 *
 * The rules are fetched once per host per day and kept in memory. The groups
 * that apply are the ones naming our agent ("totalsubmission") or, failing
 * that, "*". Matching follows RFC 9309: the longest matching rule wins, Allow
 * wins a tie, `*` is a wildcard and `$` anchors the end.
 *
 * A missing robots.txt (404) allows everything. A robots.txt that cannot be
 * fetched at all (network error, 5xx) blocks the host for this run, which is
 * what RFC 9309 asks for: unreachable means "assume disallowed".
 */

const AGENT = "totalsubmission";
const TTL_MS = 24 * 60 * 60 * 1000;

type Rule = { allow: boolean; pattern: string };
type Entry = { rules: Rule[] | "deny-all"; fetchedAt: number };

const cache = new Map<string, Entry>();

export function parseRobots(text: string, agent = AGENT): Rule[] {
  type Group = { agents: string[]; rules: Rule[] };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === "allow" || field === "disallow") {
      // An empty Disallow means "nothing is disallowed".
      if (!value) continue;
      current.rules.push({ allow: field === "allow", pattern: value });
    }
  }

  const named = groups.filter((group) => group.agents.some((name) => name !== "*" && agent.includes(name)));
  const chosen = named.length > 0 ? named : groups.filter((group) => group.agents.includes("*"));
  return chosen.flatMap((group) => group.rules);
}

function ruleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${body
      .split("*")
      .map((piece) => piece.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}${anchored ? "$" : ""}`,
  );
  return regex.test(path);
}

/** True when `rules` allow `path` (path + query, e.g. "/events?page=1"). */
export function rulesAllow(rules: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rules) {
    if (!ruleMatches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

/** Fetches (or reuses) a host's rules and says whether `url` may be read. */
export async function robotsAllows(
  url: string,
  fetchImpl?: typeof fetch,
): Promise<{ allowed: boolean; reason?: string }> {
  const target = new URL(url);
  const origin = target.origin;
  let entry = cache.get(origin);

  if (!entry || Date.now() - entry.fetchedAt > TTL_MS) {
    try {
      const result = await fetchDocument(`${origin}/robots.txt`, { fetchImpl }, "text/plain,*/*;q=0.5");
      entry = { rules: parseRobots(result.body), fetchedAt: Date.now() };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // 4xx: there is no robots.txt, so nothing is disallowed.
      if (/HTTP 4\d\d/.test(message)) {
        entry = { rules: [], fetchedAt: Date.now() };
      } else {
        return { allowed: false, reason: `robots.txt unreachable for ${target.host}: ${message}` };
      }
    }
    cache.set(origin, entry);
  }

  if (entry.rules === "deny-all") return { allowed: false, reason: "robots.txt denies all" };
  const path = `${target.pathname}${target.search}`;
  return rulesAllow(entry.rules, path)
    ? { allowed: true }
    : { allowed: false, reason: `robots.txt disallows ${path} on ${target.host}` };
}
