/**
 * Component entry for the GOOD weapon / artifact slices: shows the cached
 * slices at once, then refreshes once the session resolves (and on
 * login/logout). Signed out, only what this device has cached.
 *
 * The Characters page's You tab uses this.
 * Call during component initialization.
 */

import { authClient } from "#lib/auth-client.js";
import {
  getRosterArtifactsCached,
  getRosterWeaponsCached,
  loadRosterArtifacts,
  loadRosterWeapons,
  rosterInventoryVersion,
} from "#lib/app/roster-inventory.js";
import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
import { fromStore } from "svelte/store";

export type RosterInventory = {
  readonly weapons: InventoryWeapon[];
  readonly artifacts: InventoryArtifact[];
};

export function useRosterInventory(): RosterInventory {
  const session = fromStore(authClient.useSession());
  const version = fromStore(rosterInventoryVersion);
  let weapons = $state<InventoryWeapon[]>(getRosterWeaponsCached() ?? []);
  let artifacts = $state<InventoryArtifact[]>(getRosterArtifactsCached() ?? []);

  function useCached() {
    weapons = getRosterWeaponsCached() ?? [];
    artifacts = getRosterArtifactsCached() ?? [];
  }

  /** Only the newest refresh may show its rows. */
  let latest = 0;
  async function refresh(signedIn: boolean) {
    const run = ++latest;
    try {
      if (signedIn) {
        // Cached slices still win inside loadRosterWeapons / loadRosterArtifacts.
        const [nextWeapons, nextArtifacts] = await Promise.all([
          loadRosterWeapons(),
          loadRosterArtifacts(),
        ]);
        if (run !== latest) return;
        weapons = nextWeapons;
        artifacts = nextArtifacts;
      } else {
        useCached();
      }
    } catch (err) {
      if (run !== latest) return;
      console.error("Roster inventory load failed:", err);
      useCached();
    }
  }

  $effect(() => {
    void version.current;
    const signedIn = !!session.current.data;
    const cachedW = getRosterWeaponsCached();
    const cachedA = getRosterArtifactsCached();
    if (cachedW) weapons = cachedW;
    if (cachedA) artifacts = cachedA;
    void refresh(signedIn);
  });

  return {
    get weapons() {
      return weapons;
    },
    get artifacts() {
      return artifacts;
    },
  };
}
