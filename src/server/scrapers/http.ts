import type { DocumentResult, FetchContext, FetchResult } from "./types";

const USER_AGENT =
  "TotalSubmission/0.1 (personal research tool) Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";

/** Minimum gap between requests to the same host. Being a polite guest matters. */
const HOST_INTERVAL_MS = 1100;

/** Waits before the second and third try when the network itself failed (not the site). */
const RETRY_DELAYS_MS = [4000, 15000];

function isNetworkBlip(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "TimeoutError" || error.name === "AbortError" || /fetch failed/i.test(error.message);
}

const lastRequestByHost = new Map<string, number>();

async function pace(url: string): Promise<void> {
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    return;
  }
  const previous = lastRequestByHost.get(host) ?? 0;
  const waitFor = previous + HOST_INTERVAL_MS - Date.now();
  if (waitFor > 0) await new Promise((resolve) => setTimeout(resolve, waitFor));
  lastRequestByHost.set(host, Date.now());
}

/**
 * Generic conditional GET. Works for HTML, JSON and RSS alike — the caller
 * decides how to interpret the body.
 */
export async function fetchDocument(
  url: string,
  ctx: FetchContext = {},
  accept = "text/html,application/xhtml+xml,application/json,application/xml;q=0.9,*/*;q=0.8",
): Promise<DocumentResult> {
  await pace(url);

  const headers: Record<string, string> = {
    "user-agent": USER_AGENT,
    accept,
    "accept-language": "en-GB,en;q=0.9,de;q=0.6,ka;q=0.4",
  };
  if (ctx.etag) headers["if-none-match"] = ctx.etag;
  if (ctx.lastModified) headers["if-modified-since"] = ctx.lastModified;

  const doFetch = ctx.fetchImpl ?? fetch;
  // A Mac that wakes from sleep, or a Wi-Fi that is still reconnecting, fails the first
  // request with "fetch failed" or a timeout. Try again twice before calling it a failure.
  let response: Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await doFetch(url, {
        headers,
        redirect: "follow",
        signal: AbortSignal.timeout(25_000),
      });
      break;
    } catch (error) {
      if (attempt >= RETRY_DELAYS_MS.length || !isNetworkBlip(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }

  if (response.status === 304) {
    return {
      body: "",
      notModified: true,
      etag: ctx.etag ?? null,
      lastModified: ctx.lastModified ?? null,
    };
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }

  return {
    body: await response.text(),
    notModified: false,
    etag: response.headers.get("etag"),
    lastModified: response.headers.get("last-modified"),
  };
}

/** Funding adapters predate the generic transport, so this keeps their shape. */
export async function fetchHtml(url: string, ctx: FetchContext = {}): Promise<FetchResult> {
  const result = await fetchDocument(url, ctx, "text/html,application/xhtml+xml");
  return {
    html: result.body,
    etag: result.etag,
    lastModified: result.lastModified,
    notModified: result.notModified,
  };
}

export async function fetchJson<T>(url: string, ctx: FetchContext = {}): Promise<DocumentResult> {
  return fetchDocument(url, ctx, "application/json");
}

export async function fetchRss(url: string, ctx: FetchContext = {}): Promise<DocumentResult> {
  return fetchDocument(url, ctx, "application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8");
}
