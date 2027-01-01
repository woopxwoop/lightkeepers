/**
 * Hand-written talent guides (`talent-guides.json`), attached to the Builds
 * summaries (ADR-0048). The sims only see damage, so a healer's or shielder's
 * talents look worthless to them.
 */
import guides from "#lib/data/talent-guides.json" with { type: "json" };
import type {
  CharacterGuidePriority,
  CharacterIndex,
  TalentDamageOrder,
  TalentSlot,
} from "#lib/types/investment.js";

/** The guides rank talents without giving levels; the owner chose these. */
export const MAIN_TALENT_MIN = 8;
export const USEFUL_TALENT_MIN = 6;

type TalentLevels = TalentDamageOrder & {
  main?: TalentSlot[];
  useful?: TalentSlot[];
};
export type TalentGuide = TalentLevels & {
  sources: string[];
  /** By build id, for builds that level talents differently (ADR-0051). */
  builds?: Record<string, TalentLevels>;
};

const allGuides = new Map(
  Object.entries(guides as Record<string, TalentGuide>),
);

/** Only guides with level minimums can bring unsimulated characters into the audit. */
export const TALENT_GUIDES: ReadonlyMap<string, TalentGuide> = new Map(
  [...allGuides].filter(
    ([, guide]) => guide.main?.length || guide.useful?.length,
  ),
);

function guidePriority(guide: TalentLevels): CharacterGuidePriority {
  return {
    override: false,
    talent_priority: guide.order,
    talent_min: Object.fromEntries([
      ...(guide.useful ?? []).map((slot) => [slot, USEFUL_TALENT_MIN]),
      ...(guide.main ?? []).map((slot) => [slot, MAIN_TALENT_MIN]),
    ]),
  };
}

/** Add the talent guide of the character, or of one build. No summary stays no summary. */
export function withTalentGuide<T extends CharacterIndex | null>(
  key: string,
  summary: T,
  build?: string,
): T {
  const guide = allGuides.get(key);
  if (!guide || !summary) return summary;
  if (!TALENT_GUIDES.has(key)) {
    if (!guide.order.length || !summary.talent_importance?.teams)
      return summary;
    const { order, conditional, tied } = guide;
    return { ...summary, talent_damage_order: { order, conditional, tied } };
  }
  return {
    ...summary,
    guide_priority: {
      ...guidePriority((build && guide.builds?.[build]) || guide),
      ...summary.guide_priority,
    },
  };
}
