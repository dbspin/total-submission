import { readFileBytes } from "@/server/projects/service";
import { getFile } from "@/server/projects/service";

export const dynamic = "force-dynamic";

/** Serves a stored file. Local-only app, so no auth layer to satisfy. */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const record = getFile(id);
  if (!record) return new Response("Not found", { status: 404 });

  const bytes = readFileBytes(id);
  if (!bytes) return new Response("File missing from disk", { status: 410 });

  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": record.mime ?? "application/octet-stream",
      "content-length": String(bytes.byteLength),
      "content-disposition": `inline; filename="${encodeURIComponent(record.title)}"`,
      "cache-control": "private, max-age=0, must-revalidate",
    },
  });
}
