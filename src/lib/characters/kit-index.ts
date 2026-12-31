/**
 * The kit panel's section index: one entry per talent, passive and
 * constellation, with the community shorthand (NA / E / Q, A1, C1) as chip
 * text and the spelled-out name for tooltips and screen readers.
 */
import type {
  CharacterKit,
  CharacterKitPassive,
} from "#lib/types/character-kit.js";

export const SKILL_LABELS: Record<string, string> = {
  normal: "Normal Attack",
  skill: "Elemental Skill",
  burst: "Elemental Burst",
};

const SKILL_SHORT: Record<string, string> = {
  normal: "NA",
  skill: "E",
  burst: "Q",
};

export type KitIndexGroup = "Talents" | "Passives" | "Constellations";

export type KitIndexEntry = {
  /** Element id of the kit row (`kit-S…`, `kit-P…`, `kit-T…`). */
  id: string;
  /** Chip text. */
  label: string;
  /** Spelled out, for the tooltip and screen readers. */
  title: string;
  group: KitIndexGroup;
  detail: CharacterKit["skills" | "passives" | "constellations"][number];
};

type PassiveLabelFields = Pick<CharacterKitPassive, "kind" | "unlock">;

/** "Ascension 1", "Utility", "Hexerei", … (also the passive card kicker). */
export function passiveKindLabel(passive: PassiveLabelFields): string {
  if (passive.kind === "hexerei") return "Hexerei";
  if (passive.kind === "polestar") return "Polestar Field";
  return passive.unlock <= 0 ? "Utility" : `Ascension ${passive.unlock}`;
}

function passiveShortLabel(passive: PassiveLabelFields): string {
  if (passive.kind === "hexerei") return "Hex";
  if (passive.kind === "polestar") return "PF";
  return passive.unlock <= 0 ? "Util" : `A${passive.unlock}`;
}

export function buildKitIndex(
  kit: Pick<CharacterKit, "skills" | "passives" | "constellations">,
): KitIndexEntry[] {
  return [
    ...kit.skills.map((skill) => ({
      detail: skill,
      id: `kit-S${skill.id}`,
      label: SKILL_SHORT[skill.type] ?? skill.type,
      title: SKILL_LABELS[skill.type] ?? skill.type,
      group: "Talents" as const,
    })),
    ...kit.passives.map((passive) => ({
      detail: passive,
      id: `kit-P${passive.id}`,
      label: passiveShortLabel(passive),
      title: passiveKindLabel(passive),
      group: "Passives" as const,
    })),
    ...kit.constellations.map((c) => ({
      detail: c,
      id: `kit-T${c.id}`,
      label: `C${c.index}`,
      title: `Constellation ${c.index}`,
      group: "Constellations" as const,
    })),
  ];
}

/** Consecutive entries of one group, in order. */
export function groupKitIndex(
  entries: readonly KitIndexEntry[],
): { group: KitIndexGroup; entries: KitIndexEntry[] }[] {
  const groups: { group: KitIndexGroup; entries: KitIndexEntry[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last?.group === entry.group) last.entries.push(entry);
    else groups.push({ group: entry.group, entries: [entry] });
  }
  return groups;
}
