import { extractCards, extractJsonLdEvents } from "../extract";
import type { EventSourceAdapter } from "../types";

/**
 * Any listing page whose events link to pages of one URL shape. The shape is
 * the source's `linkPattern` config (a regular expression tested against the
 * link's path), so a new gallery or venue needs a seed row, not code.
 * Optional `categoryPattern` names the lines that are genre tags.
 */
export const cardsAdapter: EventSourceAdapter = {
  key: "cards",
  label: "Listing page (cards by link shape)",
  transport: "html",
  notes: "Set linkPattern in the source config, e.g. ^/events/[^/]+/?$.",
  parse(body, ctx) {
    const structured = extractJsonLdEvents(body, ctx);
    if (structured.length > 0) return structured;
    if (!ctx.config.linkPattern) return [];
    return extractCards(body, ctx, {
      linkPattern: new RegExp(ctx.config.linkPattern, "i"),
      categoryLines: ctx.config.categoryPattern ? new RegExp(ctx.config.categoryPattern, "i") : undefined,
    });
  },
};
