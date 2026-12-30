/**
 * The player's saved material amounts in this tab (ADR-0044): loading them,
 * removing them from Settings, and undoing that. Imports save them with the
 * roster (`ImportSection`), never through here.
 *
 * Signed in they come from `/api/roster/materials`. Signed out they are in the
 * browser, in the bag that belongs to the saved roster (`roster-inventory.ts`).
 */
import { get, writable, type Readable } from "svelte/store";
import {
  guestBag,
  loadGuestMaterials,
  storeGuestMaterials,
} from "#lib/app/roster-inventory.js";
import {
  parseSavedMaterials,
  type MaterialsState,
  type SavedMaterials,
} from "#lib/planner/saved-materials.js";

export type OwnedMaterialsView = {
  /** Only once `loaded` does null mean that none are saved. */
  saved: SavedMaterials | null;
  /** What Undo would put back. */
  removed: SavedMaterials | null;
  busy: boolean;
  error: string;
  /** `failed`: the first read did, so nothing is known. */
  status: "loading" | "loaded" | "failed";
};

/** Where one account's amounts, or a guest's, are kept. */
export type MaterialsSource = {
  load(): Promise<MaterialsState>;
  /** Removes `shown` unless it was replaced. Returns what is there now. */
  remove(shown: SavedMaterials): Promise<MaterialsState>;
  /** Puts it back if it is what was removed. Returns what is there now. */
  restore(removed: SavedMaterials): Promise<MaterialsState>;
};

const ENDPOINT = "/api/roster/materials";
const TIMEOUT_MS = 15_000;

export function accountSource(account: string): MaterialsSource {
  async function request(
    method: string,
    body?: Record<string, unknown>,
  ): Promise<MaterialsState> {
    const res = await fetch(ENDPOINT, {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(body
        ? {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ account, ...body }),
          }
        : {}),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const now = (await res.json()) as Record<string, unknown>;
    if (now.account !== account) throw new Error("Signed-in user changed");
    return {
      saved: parseSavedMaterials(now.saved),
      removedAt: typeof now.removedAt === "string" ? now.removedAt : null,
    };
  }
  return {
    load: () => request("GET"),
    remove: ({ updatedAt }) => request("DELETE", { updatedAt }),
    restore: (removed) => request("POST", removed),
  };
}

export function guestSource(
  // Tests run two tabs, each with its own copy of the module.
  bag = { guestBag, loadGuestMaterials, storeGuestMaterials },
): MaterialsSource {
  /** Every import gets its own bag: another bag may be of another roster. */
  let removed: { bag: string | undefined; at: string } | null = null;
  const now = (): MaterialsState => {
    const saved = bag.loadGuestMaterials();
    const undoable = !saved && removed && removed.bag === bag.guestBag();
    return { saved, removedAt: undoable ? removed!.at : null };
  };
  const store = (amounts: SavedMaterials | null) => {
    if (!bag.storeGuestMaterials(amounts)) throw new Error("Storage refused");
  };
  return {
    load: async () => now(),
    async remove(shown) {
      if (now().saved?.updatedAt === shown.updatedAt) {
        store(null);
        removed = { bag: bag.guestBag(), at: shown.updatedAt };
      }
      return now();
    },
    async restore(amounts) {
      if (now().removedAt === amounts.updatedAt) store(amounts);
      return now();
    },
  };
}

const EMPTY: OwnedMaterialsView = {
  saved: null,
  removed: null,
  busy: false,
  error: "",
  status: "loading",
};

export function createOwnedMaterials(
  sourceOf: (account: string | null) => MaterialsSource = (account) =>
    account === null ? guestSource() : accountSource(account),
) {
  const view = writable<OwnedMaterialsView>(EMPTY);
  let account: string | null | undefined;
  let source: MaterialsSource | null = null;
  /** The amounts this tab last tried to remove. The reply may have been lost. */
  let mine: SavedMaterials | null = null;
  /** Only the newest load may show its result. */
  let latest = 0;
  /** A load was asked for while a button's request ran. */
  let again = false;

  const patch = (part: Partial<OwnedMaterialsView>) =>
    view.update((now) => ({ ...now, ...part }));

  /** Undo is offered only while the removed amounts are the ones held here. */
  function show({ saved, removedAt }: MaterialsState) {
    const undoable = !saved && removedAt && mine?.updatedAt === removedAt;
    patch({
      saved,
      removed: undoable ? mine : null,
      error: "",
      status: "loaded",
    });
  }

  /** False when it failed or something newer took over. */
  async function load(from: MaterialsSource): Promise<boolean> {
    const run = ++latest;
    try {
      const now = await from.load();
      if (run !== latest || from !== source) return false;
      show(now);
      return true;
    } catch (err) {
      console.error("Loading owned materials failed:", err);
      if (run === latest && from === source && get(view).status === "loading")
        patch({ status: "failed" });
      return false;
    }
  }

  async function change(
    from: MaterialsSource,
    work: () => Promise<MaterialsState>,
    failed: () => Promise<void>,
  ): Promise<void> {
    // A load already running may answer with what was there before.
    latest += 1;
    patch({ busy: true, error: "" });
    try {
      const now = await work();
      if (from === source) show(now);
    } catch (err) {
      console.error("Changing owned materials failed:", err);
      if (from === source) await failed();
    }
    if (from !== source) return;
    patch({ busy: false });
    if (again) {
      again = false;
      await load(from);
    }
  }

  return {
    view: { subscribe: view.subscribe } as Readable<OwnedMaterialsView>,

    /** Show `next`'s amounts, loading them again if they are already shown. */
    async open(next: string | null): Promise<void> {
      if (next !== account || !source) {
        account = next;
        source = sourceOf(next);
        again = false;
        mine = null;
        view.set(EMPTY);
      }
      if (get(view).busy) again = true;
      else await load(source);
    },

    async remove(): Promise<void> {
      const from = source;
      const { saved: shown, busy } = get(view);
      if (!from || !shown || busy) return;
      mine = shown;
      await change(
        from,
        () => from.remove(shown),
        async () => {
          // Only the answer may have been lost.
          await load(from);
          if (from === source && get(view).saved?.updatedAt === shown.updatedAt)
            patch({ error: "Couldn't remove them. Try again." });
        },
      );
    },

    async undo(): Promise<void> {
      const from = source;
      const { removed, busy } = get(view);
      if (!from || !removed || busy) return;
      await change(
        from,
        () => from.restore(removed),
        async () => {
          await load(from);
          if (from === source && get(view).removed)
            patch({ error: "Couldn't undo. Try again." });
        },
      );
    },
  };
}

export type OwnedMaterialsStore = ReturnType<typeof createOwnedMaterials>;

let instance: OwnedMaterialsStore | null = null;

/** This tab's amounts. Components use `useOwnedMaterials()`. */
export function ownedMaterials(): OwnedMaterialsStore {
  instance ??= createOwnedMaterials();
  return instance;
}

/** "From today", "From 2 days ago": by the player's own calendar. */
export function amountsFrom(updatedAt: string, now = new Date()): string {
  const midnight = (at: Date) =>
    Date.UTC(at.getFullYear(), at.getMonth(), at.getDate());
  const days = Math.round(
    (midnight(now) - midnight(new Date(updatedAt))) / 86_400_000,
  );
  const ago = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  return `From ${ago.format(-Math.max(0, days), "day")}`;
}
