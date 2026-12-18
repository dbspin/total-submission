import type { Source } from "../db/schema";
import { notify } from "../notify";

/**
 * Tells the person when a feed they added stops working. Only the first
 * failure after a good run speaks, so a site that stays down does not send a
 * notification every night. The Settings → My places list shows the same state
 * as a "failing" badge for as long as it lasts.
 */
export function notifyPlaceFeedBroke(source: Pick<Source, "id" | "name" | "lastStatus">, message: string): void {
  if (!source.id.startsWith("place:") || source.lastStatus !== "ok") return;
  notify({
    kind: "scrape_error",
    title: `${source.name}: feed stopped working`,
    body: `${message} The feed may have moved or closed. Open Settings → My places to check or remove it.`,
    url: "/settings#places",
    entityType: "source",
    entityId: source.id,
  });
}
