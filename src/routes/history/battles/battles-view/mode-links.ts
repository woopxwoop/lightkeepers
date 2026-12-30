import {
  BATTLE_MODES,
  MODE_NAMES,
  type HistoryMode,
} from "#lib/boards/battle-history.js";
import { battlesPath, type NavLink } from "#lib/ui/nav-links.js";

/** A mode's page, with every season. */
export const modePath = (mode: HistoryMode) => `${battlesPath}/${mode}`;

export const modeLinks: NavLink[] = BATTLE_MODES.map((mode) => ({
  label: MODE_NAMES[mode],
  path: modePath(mode),
}));
