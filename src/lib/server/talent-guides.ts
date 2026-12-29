/**
 * Hand-written talent guides (`talent-guides.json`), attached to the Builds
 * summaries (ADR-0048). The sims only see damage, so a healer's or shielder's
 * talents look worthless to them.
 */
import guides from "#lib/data/talent-guides.json" with { type: "json" };
import type {
  CharacterGuidePriority,
  CharacterIndex,
  TalentSlot,
} from "#lib/types/investment.js";

/** The guides rank talents without giving levels; the owner chose these. */
export const MAIN_TALENT_MIN = 8;
export const USEFUL_TALENT_MIN = 6;

export type TalentGuide = {
  sources: string[];
  /** Most important first. A talent left out can stay low. */
  order: TalentSlot[];
  main?: TalentSlot[];
  useful?: TalentSlot[];
};

export const TALENT_GUIDES: ReadonlyMap<string, TalentGuide> = new Map(
  Object.entries(guides as Record<string, TalentGuide>),
);

function guidePriority(guide: TalentGuide): CharacterGuidePriority {
  return {
    override: false,
    talent_priority: guide.order,
    talent_min: Object.fromEntries([
      ...(guide.useful ?? []).map((slot) => [slot, USEFUL_TALENT_MIN]),
      ...(guide.main ?? []).map((slot) => [slot, MAIN_TALENT_MIN]),
    ]),
  };
}

/** Add the character's talent guide. No summary stays no summary. */
export function withTalentGuide<T extends CharacterIndex | null>(
  key: string,
  summary: T,
): T {
  const guide = TALENT_GUIDES.get(key);
  if (!guide || !summary) return summary;
  return {
    ...summary,
    guide_priority: { ...guidePriority(guide), ...summary.guide_priority },
  };
}
