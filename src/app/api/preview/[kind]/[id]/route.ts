import { PreviewError, previewUrl, urlFor, type PreviewKind } from "@/server/preview/service";

export const dynamic = "force-dynamic";

const KINDS: PreviewKind[] = ["job", "opportunity", "application", "event"];

/** Reader-view preview of the original page behind a job, scheme or application. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ kind: string; id: string }> },
) {
  const { kind, id } = await context.params;
  if (!KINDS.includes(kind as PreviewKind)) {
    return Response.json({ error: "Unknown kind." }, { status: 404 });
  }
  const url = urlFor(kind as PreviewKind, id);
  if (!url) return Response.json({ error: "There's no original link saved for this." }, { status: 404 });

  try {
    const preview = await previewUrl(url);
    return Response.json(preview, { headers: { "cache-control": "private, max-age=600" } });
  } catch (error) {
    const status = error instanceof PreviewError ? error.status : 500;
    const message = error instanceof PreviewError ? error.message : "Something went wrong reading the page.";
    return Response.json({ error: message, url }, { status });
  }
}
