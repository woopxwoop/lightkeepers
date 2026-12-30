/**
 * The calculator-goals synced document for this tab
 * (design: docs/design/account-sync.md).
 *
 * The one entry point for goals data. Pages read `goalsSync().view` through
 * `useGoalsDraft` (`goals-draft.svelte.ts`). The root layout calls
 * `setAccount` when the session settles and `watchGoalsConflicts` for the
 * over-cap question. Nothing else reads or writes goal storage or calls
 * `/api/calculator-goals`.
 */

import { get } from "svelte/store";
import {
  emptyGoalsState,
  MAX_CALCULATOR_GOALS,
  parseGoalsState,
} from "#lib/planner/calculator-goals.js";
import { loadUpgradeCosts } from "#lib/app/upgrade-costs.js";
import {
  goalsAfterRoster,
  type WeaponsForGoals,
} from "#lib/planner/goals-from-roster.js";
import {
  cancelGoalsSyncConflict,
  goalsSyncConflict,
  promptGoalsSyncConflict,
} from "#lib/app/goals-sync-conflict.js";
import { goalsDocSpec } from "#lib/sync/goals-doc.js";
import {
  browserSlotStorage,
  memorySlotStorage,
  retainUntilStored,
  type SlotStorage,
} from "#lib/sync/storage.js";
import { decodeSlot, type SyncSlot } from "#lib/sync/slot.js";
import {
  createSyncedDoc,
  type SyncedDoc,
  type SyncView,
} from "#lib/sync/synced-doc.js";
import { fetchTransport, type SyncTransport } from "#lib/sync/transport.js";
import type { CalculatorGoalsState } from "#lib/types/calculator-goals.js";

/** Keys from before per-account slots. Read once, then removed. */
const LEGACY_GOALS_KEY = "calculatorGoals";
const LEGACY_RECOVERY_KEY = "calculatorGoalsRecovery";

/**
 * Move the old single-key goals into a slot, once.
 *
 * The old key had no owner. A failed-read recovery record names the account
 * whose edits were still unsent, so those goals go to that account's slot as
 * unsent (a read merges them, the user saves). Otherwise they go to the
 * guest slot: an account with no server copy adopts them on sign-in, the
 * same as the old first upload. An existing slot keeps its goals; legacy
 * goals it does not already contain are added. When they do not fit under
 * the cap, the slot asks (a device question, legacy goals as the other
 * copy) instead. The old keys are removed only once that data is stored.
 *
 * The recovery record's `baseJson` is the copy both sides last agreed on.
 * It becomes the slot's `detached` base (no revision is known), so the first read keeps local deletes
 * and lets newer cloud changes win over untouched goals.
 *
 * The old keys are removed only once the slot is stored. A full storage
 * leaves them for the next load instead of losing the goals. When the slot
 * cannot be stored, the migrated slot is returned so this tab can show it
 * until a write succeeds — an empty in-memory guest would let a later save
 * create a slot and the next load would then delete the legacy copy.
 */
export function migrateLegacyGoals(
  storage: SlotStorage,
): { key: string; slot: SyncSlot<CalculatorGoalsState> } | null {
  const legacy = storage.read(LEGACY_GOALS_KEY);
  if (legacy !== null) {
    const recovery = storage.read(LEGACY_RECOVERY_KEY) as {
      userId?: unknown;
      baseJson?: unknown;
    } | null;
    const owner =
      typeof recovery?.userId === "string" && recovery.userId.length > 0
        ? recovery.userId
        : null;
    const key = `lk:${goalsDocSpec.key}:${owner ?? "guest"}`;
    const legacyState = parseGoalsState(legacy);
    const base = owner !== null ? legacyRecoveryBase(recovery?.baseJson) : null;
    const fresh: SyncSlot<CalculatorGoalsState> = {
      v: goalsDocSpec.schemaVersion,
      data: legacyState,
      dirty: owner !== null,
      // The agreed copy is known, its revision is not.
      server: base ? { state: "detached", base } : { state: "unseen" },
    };
    const existing = storage.read(key);
    if (existing === null) {
      const stored = storage.write(key, fresh);
      if (!stored) return { key, slot: fresh };
    } else {
      const slot = decodeSlot(
        existing,
        (value) => parseGoalsState(value),
        emptyGoalsState,
        goalsDocSpec.schemaVersion,
      );
      const ids = new Set(slot.data.goals.map((goal) => goal.id));
      const missing = legacyState.goals.filter((goal) => !ids.has(goal.id));
      if (missing.length > 0) {
        const mergedState = parseGoalsState({
          goals: [...slot.data.goals, ...missing],
          selectedId: slot.data.selectedId ?? legacyState.selectedId,
        });
        const retained = new Set(mergedState.goals.map((goal) => goal.id));
        if (missing.some((goal) => !retained.has(goal.id))) {
          // Both lists do not fit under the cap. Ask, the same as any other
          // over-cap question: the legacy goals are the other copy. Storing
          // the question completes the move, so the old keys go.
          // An open question already holds that place; try on the next load.
          if (slot.ask) return null;
          const asked: SyncSlot<CalculatorGoalsState> = {
            ...slot,
            ask: {
              source: "device",
              remote: legacyState,
              server: slot.server,
              dirty: true,
              // No common copy: every goal on either side counts as added.
              base: null,
            },
          };
          const stored = storage.write(key, asked);
          if (!stored) return { key, slot: asked };
          clearLegacyGoalsKeys(storage);
          return null;
        }
        const merged: SyncSlot<CalculatorGoalsState> = {
          ...slot,
          data: mergedState,
          dirty: slot.dirty || missing.length > 0,
        };
        const stored = storage.write(key, merged);
        if (!stored) return { key, slot: merged };
      }
    }
  }
  clearLegacyGoalsKeys(storage);
  return null;
}

/** Drop the pre-slot keys once their goals are in a slot. */
export function clearLegacyGoalsKeys(storage: SlotStorage): void {
  storage.remove(LEGACY_GOALS_KEY);
  storage.remove(LEGACY_RECOVERY_KEY);
}

/** The old recovery record's agreed copy, or null when unreadable. */
function legacyRecoveryBase(baseJson: unknown): CalculatorGoalsState | null {
  if (typeof baseJson !== "string" || baseJson.length === 0) return null;
  try {
    return parseGoalsState(JSON.parse(baseJson) as unknown);
  } catch {
    return null;
  }
}

/** SSR renders the loading state; it never reads or sends. */
const offlineTransport: SyncTransport = {
  read: async () => ({ status: "error", message: "unavailable" }),
  write: async () => ({ status: "error", message: "unavailable" }),
};

let instance: SyncedDoc<CalculatorGoalsState> | null = null;

/** This tab's goals document. Server renders get a fresh, inert one. */
export function goalsSync(): SyncedDoc<CalculatorGoalsState> {
  if (typeof window === "undefined") {
    return createSyncedDoc(goalsDocSpec, {
      storage: memorySlotStorage(),
      transport: offlineTransport,
    });
  }
  if (!instance) {
    const storage = browserSlotStorage();
    const pending = migrateLegacyGoals(storage);
    instance = createSyncedDoc(goalsDocSpec, {
      storage: pending
        ? retainUntilStored(storage, pending.key, pending.slot, () =>
            clearLegacyGoalsKeys(storage),
          )
        : storage,
      transport: withGoalLimit(
        fetchTransport(goalsDocSpec.endpoint, goalsDocSpec.field),
      ),
    });
  }
  return instance;
}

/** Null when the catalog can't be loaded: weapon goals wait for a next import. */
async function weaponsForGoals(
  bag: WeaponsForGoals["bag"],
  loadCosts: typeof loadUpgradeCosts,
): Promise<WeaponsForGoals | null> {
  if (!bag.length) return null;
  try {
    return { bag, catalog: (await loadCosts()).weapons };
  } catch (err) {
    console.error("Weapon names for goals:", err);
    return null;
  }
}

/**
 * Bring goals up to the levels in an import: its roster and its weapons. The
 * companion app's upload does the same on the server (`saveCaptureGoals`).
 * Reads the server's goals first: this tab's may still be loading, or old. An
 * open question about the goals is left for the user to answer first.
 */
export async function updateGoalsFromRoster(
  roster: Parameters<typeof goalsAfterRoster>[1],
  bag: WeaponsForGoals["bag"],
  sync = goalsSync(),
  loadCosts = loadUpgradeCosts,
): Promise<void> {
  const { ready, account } = get(sync.view);
  if (!ready) return;
  const [weapons] = await Promise.all([
    weaponsForGoals(bag, loadCosts),
    sync.refresh(),
  ]);
  const view = get(sync.view);
  if (view.account !== account) return;
  if (view.status === "ask") {
    const stop = sync.view.subscribe((next) => {
      if (next.account === account && next.status === "ask") return;
      stop();
      queueMicrotask(() => {
        if (get(sync.view).account === account) {
          void updateGoalsFromRoster(roster, bag, sync, loadCosts).catch(
            (err: unknown) => {
              console.error(
                "Updating goals after answering sync question:",
                err,
              );
            },
          );
        }
      });
    });
    return;
  }
  const raised = goalsAfterRoster(view.data, roster, weapons);
  if (raised !== view.data) await sync.commit(raised);
}

/**
 * Every write says how many goals this client shows. The server keeps stored
 * goals past the limit of a client that does not say (one from before the
 * cap was raised), since that client cut them off without deleting them.
 */
export function withGoalLimit(transport: SyncTransport): SyncTransport {
  return {
    ...transport,
    write: (wire, baseRev, account, attach) =>
      transport.write(wire, baseRev, account, {
        ...attach,
        goalLimit: MAX_CALCULATOR_GOALS,
      }),
  };
}

/** Opens the conflict popup again after it was dismissed. Set by the watcher. */
let reopenGoalsConflict: () => void = () => {};

/**
 * The layout calls this once. While goals are `ask` (the lists cannot be
 * combined under the cap), show the choice. Save does not pick a side; this
 * popup does. Dismiss leaves the question open.
 */
export function watchGoalsConflicts(): () => void {
  const sync = goalsSync();
  /** Account + other list already showing, so one question shows once. */
  let shown = "";
  let account: string | null | undefined;

  async function ask(view: SyncView<CalculatorGoalsState>) {
    const remote = view.remote;
    if (!remote) return;
    const choice = await promptGoalsSyncConflict(
      view.remoteSource === "device",
    );
    if (get(sync.view).account !== view.account) return;
    if (get(sync.view).status !== "ask") return;
    if (choice === "keep-local") {
      await sync.resolve("local", remote);
      return;
    }
    if (choice === "keep-remote") await sync.resolve("remote", remote);
  }

  reopenGoalsConflict = () => {
    const view = get(sync.view);
    if (view.status !== "ask" || !view.remote) return;
    if (get(goalsSyncConflict)) return;
    shown = JSON.stringify([view.account, view.remote]);
    void ask(view);
  };

  const stop = sync.view.subscribe((view) => {
    if (view.account !== account) {
      account = view.account;
      shown = "";
      cancelGoalsSyncConflict();
    }
    if (view.status !== "ask") {
      shown = "";
      cancelGoalsSyncConflict();
      return;
    }
    if (!view.remote) return;
    const key = JSON.stringify([view.account, view.remote]);
    // Dedup while this conflict is unanswered. Dismiss leaves it open;
    // Save calls `revealGoalsConflict` to show it again.
    if (key === shown) return;
    shown = key;
    void ask(view);
  });

  return () => {
    reopenGoalsConflict = () => {};
    stop();
    cancelGoalsSyncConflict();
  };
}

/** Show the goals conflict if it is open and the popup is not. */
export function revealGoalsConflict(): void {
  reopenGoalsConflict();
}
