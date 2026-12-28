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
  type SavedMaterials,
} from "#lib/planner/saved-materials.js";

export type OwnedMaterialsView = {
  /** Null: none saved, or not loaded yet. */
  saved: SavedMaterials | null;
  /** What Undo would put back. */
  removed: SavedMaterials | null;
  busy: boolean;
  error: string;
};

/** Where one account's amounts, or a guest's, are kept. */
export type MaterialsSource = {
  /** Undo works only while this stays the same. */
  key(): string;
  load(): Promise<SavedMaterials | null>;
  /** Returns what was removed, null when nothing was there. */
  remove(): Promise<SavedMaterials | null>;
  /** Puts it back if nothing newer is saved. Returns what is saved now. */
  restore(removed: SavedMaterials): Promise<SavedMaterials | null>;
};

const ENDPOINT = "/api/roster/materials";
const TIMEOUT_MS = 15_000;

async function request(
  method: string,
  body?: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(ENDPOINT, {
    method,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export function accountSource(account: string): MaterialsSource {
  return {
    key: () => account,
    async load() {
      const body = await request("GET");
      if (body.account !== account) throw new Error("Signed-in user changed");
      return parseSavedMaterials(body.saved);
    },
    async remove() {
      const { removed } = await request("DELETE", { account });
      return parseSavedMaterials(removed);
    },
    async restore(removed) {
      const { saved } = await request("POST", { account, ...removed });
      return parseSavedMaterials(saved);
    },
  };
}

export function guestSource(
  // Tests run two tabs, each with its own copy of the module.
  bag = { guestBag, loadGuestMaterials, storeGuestMaterials },
): MaterialsSource {
  return {
    // Every import gets its own bag, so nothing newer can be in the same one.
    // Another bag may belong to a different roster.
    key: () => bag.guestBag() ?? "",
    load: async () => bag.loadGuestMaterials(),
    async remove() {
      const saved = bag.loadGuestMaterials();
      if (!bag.storeGuestMaterials(null)) throw new Error("Storage refused");
      return saved;
    },
    async restore(removed) {
      if (!bag.storeGuestMaterials(removed)) throw new Error("Storage refused");
      return bag.loadGuestMaterials();
    },
  };
}

const EMPTY: OwnedMaterialsView = {
  saved: null,
  removed: null,
  busy: false,
  error: "",
};

export function createOwnedMaterials(
  sourceOf: (account: string | null) => MaterialsSource = (account) =>
    account === null ? guestSource() : accountSource(account),
) {
  const view = writable<OwnedMaterialsView>(EMPTY);
  let account: string | null | undefined;
  let source: MaterialsSource | null = null;
  /** `source.key()` when `removed` was removed. */
  let removedFrom = "";
  /** Only the newest load may show its result. */
  let latest = 0;
  /** A load was asked for while a button's request ran. */
  let again = false;

  const patch = (part: Partial<OwnedMaterialsView>) =>
    view.update((now) => ({ ...now, ...part }));

  /** False when it failed or something newer took over. */
  async function load(from: MaterialsSource): Promise<boolean> {
    const run = ++latest;
    try {
      const saved = await from.load();
      if (run !== latest || from !== source) return false;
      const { removed } = get(view);
      const undoable = !saved && removed && from.key() === removedFrom;
      patch({ saved, removed: undoable ? removed : null, error: "" });
      return true;
    } catch (err) {
      console.error("Loading owned materials failed:", err);
      return false;
    }
  }

  async function change(
    from: MaterialsSource,
    work: () => Promise<void>,
    failed: () => Promise<void>,
  ): Promise<void> {
    // A load already running may answer with what was there before.
    latest += 1;
    patch({ busy: true, error: "" });
    try {
      await work();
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
        view.set(EMPTY);
      }
      if (get(view).busy) again = true;
      else await load(source);
    },

    async remove(): Promise<void> {
      const from = source;
      const { saved: shown, busy } = get(view);
      if (!from || !shown || busy) return;
      const key = from.key();
      const gone = (removed: SavedMaterials | null) => {
        removedFrom = key;
        patch({ saved: null, removed });
      };
      await change(
        from,
        async () => {
          const removed = await from.remove();
          if (from === source) gone(removed);
        },
        async () => {
          // Only the answer may have been lost.
          if ((await load(from)) && !get(view).saved) gone(shown);
          else if (from === source)
            patch({ error: "Couldn't remove them. Try again." });
        },
      );
    },

    async undo(): Promise<void> {
      const from = source;
      const { removed, busy } = get(view);
      if (!from || !removed || busy) return;
      if (from.key() !== removedFrom) {
        await load(from);
        return;
      }
      await change(
        from,
        async () => {
          const saved = await from.restore(removed);
          if (from === source) patch({ saved, removed: null });
        },
        async () => {
          await load(from);
          if (from === source && !get(view).saved)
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
