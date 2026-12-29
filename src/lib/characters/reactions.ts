/** Team reactions that artifact set labels can name ("Stellar Swirl teams"). */
import { ELEMENT_COLORS } from "#lib/characters/element-colors.js";

/** `icons`: game texture, then the elements of its top-left and bottom-right symbols. */
const REACTIONS = {
  stellarSwirl: {
    name: "Stellar Swirl",
    icons: [["UI_MessageIcon_StarSwirlIce", "Cryo", "Anemo"]],
  },
  stellarConduct: {
    name: "Stellar-Conduct",
    icons: [["UI_MessageIcon_StarSuperconductor", "Cryo", "Electro"]],
  },
  lunarCharged: {
    name: "Lunar-Charged",
    icons: [["UI_MessageIcon_MoonElectrification", "Hydro", "Electro"]],
  },
  lunarBloom: {
    name: "Lunar-Bloom",
    icons: [["UI_MessageIcon_MoonOvergrow", "Dendro", "Hydro"]],
  },
  lunarCrystallize: {
    name: "Lunar-Crystallize",
    icons: [["UI_MessageIcon_MoonCrystallize", "Geo", "Hydro"]],
  },
  /** Any Lunar reaction. The game has no icon of its own for it. */
  lunar: {
    name: "Lunar",
    icons: [
      ["UI_MessageIcon_MoonElectrification", "Hydro", "Electro"],
      ["UI_MessageIcon_MoonOvergrow", "Dendro", "Hydro"],
      ["UI_MessageIcon_MoonCrystallize", "Geo", "Hydro"],
    ],
  },
} as const;

export type Reaction = keyof typeof REACTIONS;

export function isReaction(value: string): value is Reaction {
  return Object.hasOwn(REACTIONS, value);
}

export function reactionName(reaction: Reaction): string {
  return REACTIONS[reaction].name;
}

export function reactionIcons(
  reaction: Reaction,
): { icon: string; colors: [string, string] }[] {
  return REACTIONS[reaction].icons.map(([icon, first, second]) => ({
    icon,
    colors: [ELEMENT_COLORS[first]!, ELEMENT_COLORS[second]!],
  }));
}
