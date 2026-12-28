/**
 * Component entry for the saved material amounts. Loads them for the active
 * account, and again when its roster changes on the server, a guest's bag
 * changes, or the player returns to the tab. Call during initialization.
 */
import { onMount, untrack } from "svelte";
import { fromStore } from "svelte/store";
import { ownedMaterials } from "#lib/app/owned-materials.js";
import { rosterInventoryVersion } from "#lib/app/roster-inventory.js";
import { rosterSync } from "#lib/app/roster-sync.js";

export function useOwnedMaterials() {
  const store = ownedMaterials();
  const roster = fromStore(rosterSync().view);
  const bag = fromStore(rosterInventoryVersion);
  const view = fromStore(store.view);
  const ready = $derived(roster.current.ready);
  const account = $derived(roster.current.account);
  const rev = $derived(roster.current.rev);

  $effect(() => {
    void rev;
    if (account === null) void bag.current;
    if (!ready) return;
    const active = account;
    untrack(() => void store.open(active));
  });

  onMount(() => {
    const onReturn = () => {
      if (document.visibilityState === "visible" && ready)
        void store.open(account);
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  });

  return {
    get saved() {
      return view.current.saved;
    },
    get removed() {
      return view.current.removed;
    },
    get busy() {
      return view.current.busy;
    },
    get status() {
      return view.current.status;
    },
    get error() {
      return view.current.error;
    },
    remove: () => void store.remove(),
    undo: () => void store.undo(),
  };
}
