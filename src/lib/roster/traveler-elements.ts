/**
 * The Traveler is one roster entry with several elements. Level, ascension,
 * weapon and artifacts are shared; constellation and talents are per element.
 *
 * `constellation` and `talents` belong to `progress.element`, the selected
 * one. The rest wait in `otherElements`. An entry without `element` was saved
 * before elements were remembered: nobody knows whose numbers those are.
 */
import type {
  RosterElementProgress,
  RosterProgress,
} from "#lib/definitions.js";
import {
  cloneRosterWeapon,
  DEFAULT_ROSTER_PROGRESS,
  travelerElementFields,
} from "#lib/roster/roster-progress.js";
import {
  TRAVELER_GUIDE_ELEMENTS,
  type TravelerGuideElement,
} from "#lib/utils.js";

type ByElement = Partial<Record<TravelerGuideElement, RosterElementProgress>>;

const STARTING: RosterElementProgress = {
  constellation: DEFAULT_ROSTER_PROGRESS.constellation,
  talents: DEFAULT_ROSTER_PROGRESS.talents,
};

/** The one Traveler entry, not a planner entry such as `PlayerBoy-Pyro`. */
export const isTravelerNameId = (nameId: string): boolean =>
  nameId === "PlayerBoy" || nameId === "PlayerGirl";

/** Constellation and talents of every element on record. */
export function knownTravelerElements(
  progress: RosterProgress | null | undefined,
): ByElement {
  if (!progress?.element) return {};
  const { element, constellation, talents, otherElements } = progress;
  return { ...otherElements, [element]: { constellation, talents } };
}

function withElement(
  shared: Pick<RosterProgress, "level" | "ascension" | "weapon">,
  element: TravelerGuideElement,
  byElement: ByElement,
): RosterProgress {
  const { constellation, talents } = byElement[element] ?? STARTING;
  return {
    level: shared.level,
    ascension: shared.ascension,
    constellation,
    talents: { ...talents },
    weapon: cloneRosterWeapon(shared.weapon),
    ...travelerElementFields(element, byElement),
  };
}

/**
 * Select an element. Numbers saved without one become that element's: the
 * player is saying whose they are.
 */
export function switchTravelerElement(
  progress: RosterProgress,
  element: TravelerGuideElement,
): RosterProgress {
  const known: ByElement = progress.element
    ? knownTravelerElements(progress)
    : { [element]: progress };
  return withElement(progress, element, known);
}

/**
 * The Traveler after an import. `best` has the shared levels and weapon, and
 * `imported` what the file says per element; elements it leaves out stay as
 * they were. A file with several doesn't say which is in use, so the selected
 * one stays if it is there. One without any is about the selected element.
 */
export function importTravelerProgress(
  previous: RosterProgress | null | undefined,
  best: RosterProgress & { key: string },
  imported: ByElement,
): RosterProgress {
  const listed = TRAVELER_GUIDE_ELEMENTS.filter((element) => imported[element]);
  const known = knownTravelerElements(previous);
  const before = previous?.element;
  if (listed.length === 0) {
    if (before) return withElement(best, before, { ...known, [before]: best });
    return {
      level: best.level,
      ascension: best.ascension,
      constellation: best.constellation,
      talents: { ...best.talents },
      weapon: cloneRosterWeapon(best.weapon),
    };
  }
  const selected =
    (before && imported[before] ? before : undefined) ??
    listed.find((element) => best.key === `Traveler${element}`) ??
    listed[0]!;
  return withElement(best, selected, { ...known, ...imported });
}
