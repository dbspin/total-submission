import { PROJECT_FORMATS, type ProjectFormatValue } from "@/server/projects/constants";
import { buildShareFile, shareFileName } from "@/server/share/share";

export const dynamic = "force-dynamic";

/**
 * Downloads a share file. `?all=1` for everything, or one or more `?format=`
 * values; `submissions=1` adds where each project went, `notes=1` adds the
 * private notes and responses on those submissions.
 */
export function GET(request: Request): Response {
  const url = new URL(request.url);
  const chosen = url.searchParams
    .getAll("format")
    .filter((value): value is ProjectFormatValue => (PROJECT_FORMATS as readonly string[]).includes(value));
  const all = url.searchParams.get("all") === "1" || chosen.length === 0;

  const file = buildShareFile({
    formats: all ? "all" : chosen,
    submissions: url.searchParams.get("submissions") === "1",
    notes: url.searchParams.get("notes") === "1",
  });
  const name = shareFileName(file);
  const ascii = name.replace(/[^\x20-\x7e]/g, "-");

  return new Response(`${JSON.stringify(file, null, 2)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
}
