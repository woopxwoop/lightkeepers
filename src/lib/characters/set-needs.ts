/**
 * Sets our sims or the game recommend that only work in some of a character's
 * teams: a teammate has to supply the reaction or element. The sims know which
 * sets win, not why, so these are kept by hand. A character whose own kit
 * causes the reaction needs no entry. A set that a character's artifact guide
 * picks is labelled in the guide instead.
 */
import type { Reaction } from "#lib/characters/reactions.js";

export type SetNeeds = { needsReaction: Reaction } | { needsElement: string };

const STELLAR_CONDUCT = { needsReaction: "stellarConduct" } as const;
const LUNAR = { needsReaction: "lunar" } as const;
const GEO = { needsElement: "Geo" } as const;
const CRYO = { needsElement: "Cryo" } as const;
const ELECTRO = { needsElement: "Electro" } as const;

/** Character GOOD key → 4-piece set GOOD key → what the team must bring. */
export const SET_NEEDS: Readonly<
  Record<string, Readonly<Record<string, SetNeeds>>>
> = {
  Bennett: { ArchaicPetra: GEO },
  HuTao: { NightOfTheSkysUnveiling: LUNAR },
  Kaeya: { ArchaicPetra: GEO },
  // Disenchantment also works with plain Superconduct, so any teammate of the
  // other element will do.
  Lohen: { DisenchantmentInDeepShadow: ELECTRO },
  Nilou: { SilkenMoonsSerenade: LUNAR },
  Wriothesley: { DisenchantmentInDeepShadow: ELECTRO },
  Xingqiu: { SilkenMoonsSerenade: LUNAR },
  YaeMiko: {
    DisenchantmentInDeepShadow: CRYO,
    HeartOfTheFurnace: STELLAR_CONDUCT,
  },
};

export function setNeeds(
  character: string | undefined,
  set: string,
): SetNeeds | undefined {
  return character === undefined ? undefined : SET_NEEDS[character]?.[set];
}
