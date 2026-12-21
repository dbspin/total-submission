// Remembers where the person was in each section, so a tab key takes them back
// to that place (filters, status button, an opened item) instead of the top.
// Client-safe, and read by the server for the ⌘1–⌘7 shortcuts.

/** Session cookie (gone when the app quits): one JSON object, section → address. */
export const TAB_MEMORY_COOKIE = "ts-tabs";
/** Scroll positions live in sessionStorage; they are only worth keeping while the app is open. */
export const TAB_SCROLL_KEY = "ts-tab-scroll";

export const TAB_SECTIONS = ["todo", "focus", "research", "projects", "jobs", "apply", "activity"] as const;
export type TabSection = (typeof TAB_SECTIONS)[number];

export function sectionOf(pathname: string): TabSection | null {
  const first = pathname.split("/")[1] ?? "";
  return (TAB_SECTIONS as readonly string[]).includes(first) ? (first as TabSection) : null;
}

/** One-off messages in the address (an error banner, "shared" notices) are not a place to return to. */
function isTransient(name: string): boolean {
  return name === "error" || name.endsWith("_error") || name === "shared" || name === "saved" || name === "notice";
}

/** The address worth remembering, or null when there is nothing beyond the section's front page. */
export function rememberableUrl(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search);
  for (const name of [...params.keys()]) if (isTransient(name)) params.delete(name);
  const text = params.toString();
  const url = text ? `${pathname}?${text}` : pathname;
  const section = sectionOf(pathname);
  return section && url !== `/${section}` ? url : null;
}

export type TabMemory = Partial<Record<TabSection, string>>;

export function parseTabMemory(raw: string | undefined | null): TabMemory {
  if (!raw) return {};
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    const out: TabMemory = {};
    for (const section of TAB_SECTIONS) {
      const url = value[section];
      // Only same-app paths inside that section; never an address from elsewhere.
      if (typeof url === "string" && (url === `/${section}` || url.startsWith(`/${section}/`) || url.startsWith(`/${section}?`))) {
        out[section] = url;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeTabMemory(memory: TabMemory): string {
  return encodeURIComponent(JSON.stringify(memory));
}
