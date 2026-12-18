import JSZip from "jszip";

import { buildManifest } from "@/server/applications/service";
import { listFiles, readFileBytes } from "@/server/projects/service";

export const dynamic = "force-dynamic";

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "application"
  );
}

function versionedName(title: string, version: number): string {
  if (version <= 1) return title;
  const dot = title.lastIndexOf(".");
  if (dot <= 0) return `${title} v${version}`;
  return `${title.slice(0, dot)} v${version}${title.slice(dot)}`;
}

/**
 * Downloadable submission pack: the manifest plus every attached file.
 *
 * Same content the snapshot hashes, packaged so it can be sent, archived, or
 * handed to a producer.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const manifest = buildManifest(id);
  if (!manifest) return new Response("Not found", { status: 404 });

  const zip = new JSZip();
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const files = listFiles("application", id);
  let added = 0;
  for (const file of files) {
    const bytes = readFileBytes(file.id);
    if (!bytes) continue;
    zip.file(`files/${versionedName(file.title, file.version)}`, bytes);
    added += 1;
  }

  zip.file(
    "README.txt",
    [
      `${manifest.application.title}`,
      manifest.application.organisation ? `Organisation: ${manifest.application.organisation}` : "",
      manifest.application.submittedAt ? `Submitted: ${manifest.application.submittedAt}` : "Not yet submitted",
      "",
      `Checklist: ${manifest.totals.done} of ${manifest.totals.requirements} done`,
      `Files included: ${added}`,
      "",
      "manifest.json contains every answer and the SHA-256 of each attached file.",
    ]
      .filter(Boolean)
      .join("\n"),
  );

  const buffer = await zip.generateAsync({ type: "nodebuffer" });

  return new Response(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${slugify(manifest.application.title)}-pack.zip"`,
      "cache-control": "no-store",
    },
  });
}
