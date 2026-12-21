import { acceptUpdate, buildUpdate } from "@/server/shared/update-file";

export const dynamic = "force-dynamic";

/** A header a web page on another site cannot add without asking this server's permission first. */
const GUARD = "x-total-submission";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** `?space=<id>`: this Mac's side of a shared project or application, as an update file to send. */
export function GET(request: Request): Response {
  const space = new URL(request.url).searchParams.get("space") ?? "";
  const built = buildUpdate(space);
  if (!built.ok) return json({ ok: false, message: built.message }, 404);
  const ascii = built.fileName.replace(/[^\x20-\x7e]/g, "-");
  return new Response(new Uint8Array(built.bytes), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(built.fileName)}`,
      "cache-control": "no-store",
    },
  });
}

/** The raw bytes of an update file in the body: take it in. Used by "Open an update" and by opening the file in the Mac app. */
export async function POST(request: Request): Promise<Response> {
  if (request.headers.get(GUARD) !== "update") return json({ ok: false, message: "Not allowed." }, 403);
  const bytes = Buffer.from(await request.arrayBuffer());
  return json(acceptUpdate(bytes));
}
