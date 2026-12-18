import os from "node:os";

import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

/** Darwin kernel major version to macOS version, for a copy run outside the launcher. */
function macosFromKernel(): string {
  const major = Number(os.release().split(".")[0]);
  if (os.platform() !== "darwin" || !Number.isFinite(major)) return os.platform();
  const name = major >= 25 ? String(major + 1) : major >= 20 ? String(major - 9) : `10.${major - 4}`;
  return `macOS ${name}`;
}

/** Version facts for the Report a problem link. Nothing personal. */
export async function GET() {
  return Response.json({
    version: pkg.version,
    build: process.env.TOTAL_SUBMISSION_BUILD ?? "dev",
    macos: process.env.TOTAL_SUBMISSION_MACOS ?? macosFromKernel(),
  });
}
