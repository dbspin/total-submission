import { cookies } from "next/headers";

import { TAB_MEMORY_COOKIE, parseTabMemory } from "@/lib/tab-memory";
import { hiddenSections } from "@/server/profile";

export const dynamic = "force-dynamic";

const ORDER = [
  { id: "todo", href: "/todo" },
  { id: "focus", href: "/focus" },
  { id: "research", href: "/research" },
  { id: "projects", href: "/projects" },
  { id: "jobs", href: "/jobs" },
  { id: "apply", href: "/apply" },
  { id: "activity", href: "/activity" },
] as const;

/**
 * ⌘1–⌘7 in the Mac menu point here. The Nth *visible* tab wins, so the shortcuts
 * match the numbers on the keys even when Jobs is hidden. A section goes back to
 * where it was left (see lib/tab-memory) rather than to its front page.
 */
export async function GET(request: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const hidden: readonly string[] = hiddenSections();
  const visible = ORDER.filter((tab) => !hidden.includes(tab.id));
  const target = visible[Number(n) - 1] ?? visible[0];
  const remembered = parseTabMemory((await cookies()).get(TAB_MEMORY_COOKIE)?.value)[target.id];
  return Response.redirect(new URL(remembered ?? target.href, request.url), 307);
}
