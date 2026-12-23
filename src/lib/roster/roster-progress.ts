/**
 * Roster investment snapshots (level / constellation / equipped weapon).
 * Persisted on `/api/roster` entries and localStorage; GOOD import fills them.
 */

import type {
  InventoryWeapon,
  RosterElementProgress,
  RosterProgress,
  RosterWeapon,
} from "#lib/definitions.js";
import type { CharacterUpgradeConfig } from "#lib/types/upgrade-costs.js";
import {
  MAX_ASCENSION,
  MAX_LEVEL,
  MAX_TALENT,
} from "#lib/planner/upgrade-costs.js";
import {
  toGoodKey,
  TRAVELER_GUIDE_ELEMENTS,
  type TravelerGuideElement,
} from "#lib/utils.js";
import {
  equippedWeaponForLocation,
  inventoryWeaponToRoster,
} from "#lib/roster/roster-inventory.js";

export const MAX_CONSTELLATION = 6;
export const MAX_REFINEMENT = 5;
export const MAX_WEAPON_KEY_LENGTH = 64;

export const DEFAULT_ROSTER_PROGRESS: RosterProgress = {
  level: 1,
  ascension: 0,
  constellation: 0,
  talents: { normal: 1, skill: 1, burst: 1 },
  weapon: null,
};

/** Level 1 with no talents raised: also what editors save when levels weren't set. */
function atStartingLevels({ level, ascension, talents }: RosterProgress) {
  return (
    level === 1 &&
    ascension === 0 &&
    talents.normal === 1 &&
    talents.skill === 1 &&
    talents.burst === 1
  );
}

/**
 * Which characters have levels and talents on record. Starting levels count
 * only for a character with a weapon, since weapons only come from imports, and
 * only if that import had levels: someone with a weapon has raised ones.
 */
export function levelsKnownIn(
  roster: readonly { progress?: RosterProgress | null }[],
): (progress: RosterProgress | null | undefined) => boolean {
  const imported = roster.some(
    ({ progress }) => progress?.weapon && !atStartingLevels(progress),
  );
  return (progress) =>
    progress != null &&
    (!atStartingLevels(progress) || (imported && progress.weapon != null));
}

export function cloneRosterWeapon(
  weapon: RosterWeapon | null | undefined,
): RosterWeapon | null {
  if (!weapon) return null;
  return {
    key: weapon.key,
    level: weapon.level,
    ascension: weapon.ascension,
    refinement: weapon.refinement,
  };
}

/** Level 1 talents and no constellation: the same as an element never set. */
const untouched = ({ constellation, talents }: RosterElementProgress) =>
  constellation === 0 &&
  talents.normal === 1 &&
  talents.skill === 1 &&
  talents.burst === 1;

/**
 * The Traveler's element fields in one fixed shape, so equal entries compare
 * equal as JSON: elements in order, without the selected or untouched ones.
 */
export function travelerElementFields(
  element: TravelerGuideElement | undefined,
  byElement: RosterProgress["otherElements"] = {},
): Pick<RosterProgress, "element" | "otherElements"> {
  if (!element) return {};
  const others = TRAVELER_GUIDE_ELEMENTS.flatMap((other) => {
    const kit = byElement[other];
    if (!kit || other === element || untouched(kit)) return [];
    const { constellation, talents } = kit;
    const { normal, skill, burst } = talents;
    return [
      [other, { constellation, talents: { normal, skill, burst } }] as const,
    ];
  });
  return {
    element,
    ...(others.length ? { otherElements: Object.fromEntries(others) } : {}),
  };
}

export function cloneRosterProgress(
  progress: RosterProgress | null | undefined,
): RosterProgress | null {
  if (!progress) return null;
  return {
    level: progress.level,
    ascension: progress.ascension,
    constellation: progress.constellation,
    talents: { ...progress.talents },
    weapon: cloneRosterWeapon(progress.weapon),
    ...travelerElementFields(progress.element, progress.otherElements),
  };
}

function intInRange(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function parseWeapon(value: unknown): RosterWeapon | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.key !== "string") return null;
  const key = row.key.trim();
  if (!key || key.length > MAX_WEAPON_KEY_LENGTH) return null;
  const level = intInRange(row.level, 1, MAX_LEVEL);
  const ascension = intInRange(row.ascension, 0, MAX_ASCENSION);
  const refinement = intInRange(row.refinement, 1, MAX_REFINEMENT);
  if (level == null || ascension == null || refinement == null) return null;
  return { key, level, ascension, refinement };
}

function parseTalents(value: unknown): RosterProgress["talents"] | null {
  if (typeof value !== "object" || value === null) return null;
  const talents = value as Record<string, unknown>;
  const normal = intInRange(talents.normal, 1, MAX_TALENT);
  const skill = intInRange(talents.skill, 1, MAX_TALENT);
  const burst = intInRange(talents.burst, 1, MAX_TALENT);
  if (normal == null || skill == null || burst == null) return null;
  return { normal, skill, burst };
}

/** Drops an element it can't read rather than the whole entry. */
function parseElementFields(row: Record<string, unknown>) {
  const element = TRAVELER_GUIDE_ELEMENTS.find((el) => el === row.element);
  const raw = row.otherElements;
  if (typeof raw !== "object" || raw === null) {
    return travelerElementFields(element);
  }
  const others: RosterProgress["otherElements"] = {};
  for (const other of TRAVELER_GUIDE_ELEMENTS) {
    const kit = (raw as Record<string, unknown>)[other];
    if (typeof kit !== "object" || kit === null) continue;
    const { constellation, talents } = kit as Record<string, unknown>;
    const cons = intInRange(constellation, 0, MAX_CONSTELLATION);
    const parsed = parseTalents(talents);
    if (cons != null && parsed) {
      others[other] = { constellation: cons, talents: parsed };
    }
  }
  return travelerElementFields(element, others);
}

/** Lenient parse for localStorage / DB rows. Invalid shapes become null. */
export function parseRosterProgress(value: unknown): RosterProgress | null {
  if (value == null) return null;
  if (typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const level = intInRange(row.level, 1, MAX_LEVEL);
  const ascension = intInRange(row.ascension, 0, MAX_ASCENSION);
  const constellation = intInRange(row.constellation, 0, MAX_CONSTELLATION);
  const talents = parseTalents(row.talents);
  if (level == null || ascension == null || constellation == null || !talents) {
    return null;
  }
  const weapon = row.weapon === undefined ? null : parseWeapon(row.weapon);
  if (row.weapon != null && weapon == null) return null;
  return {
    level,
    ascension,
    constellation,
    talents,
    weapon,
    ...parseElementFields(row),
  };
}

export function progressToCharacterStart(
  progress: RosterProgress,
): CharacterUpgradeConfig {
  return {
    level: progress.level,
    ascension: progress.ascension,
    talents: { ...progress.talents },
  };
}

/** GOOD / roster display-name keys that identify this catalog row. */
export function goodKeysForRosterName(name: string | null): string[] {
  const key = toGoodKey(name);
  if (!key) return [];
  if (key !== "Traveler") return [key];
  return [
    "Traveler",
    ...TRAVELER_GUIDE_ELEMENTS.map((element) => `Traveler${element}`),
  ];
}

/**
 * The Traveler as one element, for its goals. Starting values when that element
 * was never set; as saved when nobody knows whose numbers they are.
 */
export function travelerProgressAs(
  progress: RosterProgress,
  element: string,
): RosterProgress {
  const { level, ascension, weapon } = progress;
  if (!progress.element) return progress;
  const { constellation, talents } =
    progress.element === element
      ? progress
      : (progress.otherElements?.[element as TravelerGuideElement] ??
        DEFAULT_ROSTER_PROGRESS);
  return {
    level,
    ascension,
    constellation,
    talents: { ...talents },
    weapon: cloneRosterWeapon(weapon),
  };
}

/** Owned roster progress for a catalog / kit `name_id`. */
export function rosterProgressForNameId(
  roster: {
    name?: string | null;
    name_id: string;
    isOwned: boolean;
    progress?: RosterProgress | null;
  }[],
  nameId: string,
  weapons?: readonly InventoryWeapon[] | null,
): RosterProgress | null {
  const exact = roster.find((c) => c.name_id === nameId && c.isOwned);
  let row = exact ?? null;
  let element: string | null = null;
  if (
    !row?.progress &&
    (nameId.startsWith("PlayerBoy-") || nameId.startsWith("PlayerGirl-"))
  ) {
    row =
      roster.find(
        (c) =>
          c.isOwned &&
          (c.name_id === "PlayerBoy" || c.name_id === "PlayerGirl"),
      ) ?? null;
    element = nameId.slice(nameId.indexOf("-") + 1);
  }
  const saved = row?.progress ?? null;
  const progress =
    saved && element ? travelerProgressAs(saved, element) : saved;
  if (!weapons?.length) return progress ?? null;

  let equipped: RosterWeapon | null = null;
  for (const key of goodKeysForRosterName(row?.name ?? null)) {
    const weapon = equippedWeaponForLocation(weapons, key);
    if (weapon) {
      equipped = inventoryWeaponToRoster(weapon);
      break;
    }
  }
  if (!progress && !equipped) return null;
  const base = cloneRosterProgress(progress) ?? {
    ...DEFAULT_ROSTER_PROGRESS,
    talents: { ...DEFAULT_ROSTER_PROGRESS.talents },
  };
  return { ...base, weapon: equipped ?? base.weapon };
}
