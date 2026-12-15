/**
 * Component entry for the GOOD weapon / artifact slices: shows the cached
 * slices at once, then refreshes once the session resolves (and on
 * login/logout). Signed out, only what this device has cached.
 *
 * Settings → Roster and the character browser's You tab both use this.
 * Call during component initialization.
 */

import { authClient } from "#lib/auth-client.js";
import {
  getRosterArtifactsCached,
  getRosterWeaponsCached,
  loadRosterArtifacts,
  loadRosterWeapons,
} from "#lib/app/roster-inventory.js";
import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
import { fromStore } from "svelte/store";

export type RosterInventory = {
  readonly weapons: InventoryWeapon[];
  readonly artifacts: InventoryArtifact[];
};

export function useRosterInventory(): RosterInventory {
  const session = fromStore(authClient.useSession());
  let weapons = $state<InventoryWeapon[]>(getRosterWeaponsCached() ?? []);
  let artifacts = $state<InventoryArtifact[]>(getRosterArtifactsCached() ?? []);

  function useCached() {
    weapons = getRosterWeaponsCached() ?? [];
    artifacts = getRosterArtifactsCached() ?? [];
  }

  async function refresh(signedIn: boolean) {
    try {
      if (signedIn) {
        // Cached slices still win inside loadRosterWeapons / loadRosterArtifacts.
        [weapons, artifacts] = await Promise.all([
          loadRosterWeapons(),
          loadRosterArtifacts(),
        ]);
      } else {
        useCached();
      }
    } catch (err) {
      console.error("Roster inventory load failed:", err);
      useCached();
    }
  }

  $effect(() => {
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
