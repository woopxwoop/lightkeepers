/**
 * Roster stores. No fetch here: the root layout feeds them from the roster
 * synced document (`rosterSync()` in `#lib/app/roster-sync.js`, which talks to
 * /api/roster). Read-only elsewhere.
 */

import { writable } from "svelte/store";
import type { CharacterOwned } from "#lib/definitions.js";

// ── Character store ────────────────────────────────────────────────────────
// Fed from the roster synced document by the root layout. Read-only elsewhere.
export const charactersOwned = writable<CharacterOwned[]>([]);
/** The account read failed and there is no local copy to display. */
export const rosterLoadFailed = writable(false);
export const charactersHydrated = writable<boolean>(false);

/** The guest or the server has confirmed that this player has no roster. */
export const showRosterSetup = writable(false);
