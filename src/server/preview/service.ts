import { getApplication, getEventUrl, getJob, getOpportunity } from "@/server/queries";

import { extractPreview, frameableFrom, type PagePreview } from "./extract";

/**
 * Fetches the original page behind a job, scheme or application and returns a
 * reader-view preview of it. The URL always comes from the database row, never
 * from the request, so this route cannot be used to fetch arbitrary pages.
 */

export type PreviewKind = "job" | "opportunity" | "application" | "event";

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 60;
const MAX_BYTES = 4 * 1024 * 1024;

const cache = new Map<string, { at: number; preview: PagePreview }>();

export function urlFor(kind: PreviewKind, id: string): string | null {
  if (kind === "job") return getJob(id)?.url ?? null;
  if (kind === "opportunity") return getOpportunity(id)?.url ?? null;
  if (kind === "application") return getApplication(id)?.application.sourceUrl ?? null;
  if (kind === "event") return getEventUrl(id);
  return null;
}

export class PreviewError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

export async function previewUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<PagePreview> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new PreviewError("The saved link isn't a valid web address.", 400);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new PreviewError("Only web pages can be previewed.", 400);
  }

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.preview;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        "accept-language": "en-GB,en;q=0.9,de;q=0.6",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "it took too long to answer" : "it couldn't be reached";
    throw new PreviewError(`The site didn't load: ${reason}.`);
  }

  if (!response.ok) {
    const hint =
      response.status === 403 || response.status === 401 || response.status === 429
        ? "it blocks apps from reading it"
        : response.status === 404 || response.status === 410
          ? "the page has been taken down"
          : `it answered ${response.status}`;
    throw new PreviewError(`The site didn't load: ${hint}.`);
  }

  const type = response.headers.get("content-type") ?? "";
  if (type && !/html|xml|text\/plain/i.test(type)) {
    throw new PreviewError("This link is a file, not a web page. Open it to view it.", 415);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new PreviewError("The page is too large to preview.", 413);

  const html = (await response.text()).slice(0, MAX_BYTES);
  const preview = extractPreview(html, response.url || url, frameableFrom(response.headers));
  // Keep the address as saved, so the "open original" link matches the app's.
  preview.url = url;

  cache.set(url, { at: Date.now(), preview });
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  return preview;
}
