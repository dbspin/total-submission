import { hiddenSections } from "@/server/profile";

export const dynamic = "force-dynamic";

const ORDER = [
  { id: "focus", href: "/focus" },
  { id: "research", href: "/research" },
  { id: "projects", href: "/projects" },
  { id: "jobs", href: "/jobs" },
  { id: "apply", href: "/apply" },
  { id: "events", href: "/events" },
  { id: "activity", href: "/activity" },
] as const;

/**
 * ⌘1–⌘7 in the Mac menu point here. The Nth *visible* tab wins, so the shortcuts
 * match the numbers on the keys even when Jobs or Events is hidden.
 */
export async function GET(request: Request, { params }: { params: Promise<{ n: string }> }) {
  const { n } = await params;
  const hidden: readonly string[] = hiddenSections();
  const visible = ORDER.filter((tab) => !hidden.includes(tab.id));
  const target = visible[Number(n) - 1] ?? visible[0];
  return Response.redirect(new URL(target.href, request.url), 307);
}
