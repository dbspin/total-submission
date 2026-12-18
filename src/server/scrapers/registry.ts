import { artsCouncilAdapter } from "./arts-council";
import { screenIrelandAdapter } from "./screen-ireland";
import { screenSkillsAdapter } from "./screen-skills";
import type { SourceAdapter } from "./types";

/** Adapters addressable by `sources.adapter_key`. */
export const ADAPTERS: Record<string, SourceAdapter> = {
  arts_council: artsCouncilAdapter,
  screen_ireland: screenIrelandAdapter,
  screen_skills: screenSkillsAdapter,
};

export function getAdapter(key: string | null | undefined): SourceAdapter | null {
  if (!key) return null;
  return ADAPTERS[key] ?? null;
}

export const ADAPTER_KEYS = Object.keys(ADAPTERS);
