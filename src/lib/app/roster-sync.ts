/**
 * The roster synced document for this tab
 * (design: docs/design/account-sync.md).
 *
 * The one entry point for roster data. The root layout calls `setAccount`,
 * `refresh`, `feedRosterStores`, and `watchRosterConflicts`. Settings saves
 * call `rosterSync().commit`. Pages keep reading `charactersOwned`, which is
 * fed from here; nothing else writes it, reads roster storage, or calls
 * `/api/roster` to save.
 */

import { needsRosterSetup } from "#lib/roster/roster-setup.js";
import { get } from "svelte/store";
import { goalsSync, updateGoalsFromRoster } from "#lib/app/goals-sync.js";
import type { Character, InventoryWeapon } from "#lib/definitions.js";
import {
  charactersHydrated,
  charactersOwned,
  showRosterSetup,
  rosterLoadFailed,
} from "#lib/stores/roster.js";
import {
  parseRosterDoc,
  rosterDocSpec,
  rosterOwnedFrom,
  type RosterDoc,
} from "#lib/sync/roster-doc.js";
import { decodeSlot, type SyncSlot } from "#lib/sync/slot.js";
import {
  browserSlotStorage,
  memorySlotStorage,
  retainUntilStored,
  type SlotStorage,
} from "#lib/sync/storage.js";
import {
  createSyncedDoc,
  type SyncedDoc,
  type SyncView,
} from "#lib/sync/synced-doc.js";
import {
  fetchTransport,
  type SyncTransport,
  type WriteReport,
} from "#lib/sync/transport.js";
import {
  IMPORT_NOT_STORED,
  importProblem,
  problemOf,
} from "#lib/app/import-problem.js";
import {
  cancelRosterSyncConflict,
  promptRosterSyncConflict,
  rosterSyncConflict,
} from "#lib/app/roster-sync-conflict.js";
import {
  clearRosterInventory,
  expireRosterInventory,
  setInventoryAccount,
  guestRosterStorage,
  useSavedGuestInventory,
} from "#lib/app/roster-inventory.js";

/** Keys from before per-account slots. Read once, then removed. */
const LEGACY_ROSTER_KEY = "charactersOwned";
const LEGACY_OWNER_KEY = "rosterOwnerUserId";
const LEGACY_SAVED_FLAG_KEY = "hasSavedRoster";

/**
 * Move the old single-key roster into a slot, once.
 *
 * The old code stamped the account that last stored the roster
 * (`rosterOwnerUserId`). A stamped roster goes to that account's slot as
 * unsent: its next read takes the server copy when they match, asks when
 * they differ, and sends it when the account has no server copy, which is
 * what the old sign-in sync did. An unstamped roster goes to the guest slot.
 * An existing slot keeps its entries; legacy characters it does not already
 * contain are added. A slot that does not decode as a roster is replaced.
 * The old keys are removed only once the slot is stored, so a full storage
 * keeps the roster for the next load.
 * When the slot cannot be stored, the migrated slot is returned so this tab
 * shows it until a write succeeds.
 */
export function migrateLegacyRoster(
  storage: SlotStorage,
): { key: string; slot: SyncSlot<RosterDoc> } | null {
  const legacy = parseRosterDoc(storage.read(LEGACY_ROSTER_KEY));
  if (legacy.length > 0) {
    const rawOwner = storage.read(LEGACY_OWNER_KEY);
    // The owner was stored as a bare string, which is not JSON.
    const owner = typeof rawOwner === "string" ? rawOwner : null;
    const key = `lk:${rosterDocSpec.key}:${owner ?? "guest"}`;
    const fresh: SyncSlot<RosterDoc> = {
      v: rosterDocSpec.schemaVersion,
      data: legacy,
      dirty: owner !== null,
      server: { state: "unseen" },
    };
    const existing = storage.read(key);
    if (existing === null) {
      const stored = storage.write(key, fresh);
      if (!stored) return { key, slot: fresh };
    } else {
      const slot = decodeSlot(
        existing,
        parseRosterDoc,
        () => [],
        rosterDocSpec.schemaVersion,
      );
      const ids = new Set(slot.data.map((entry) => entry.name_id));
      const missing = legacy.filter((entry) => !ids.has(entry.name_id));
      if (missing.length > 0) {
        const merged: SyncSlot<RosterDoc> = {
          ...slot,
          data: parseRosterDoc([...slot.data, ...missing]),
          dirty: slot.dirty || owner !== null,
        };
        const stored = storage.write(key, merged);
        if (!stored) return { key, slot: merged };
      }
    }
  }
  clearLegacyRosterKeys(storage);
  return null;
}

/** Drop the pre-slot keys once their characters are in a slot. */
export function clearLegacyRosterKeys(storage: SlotStorage): void {
  storage.remove(LEGACY_ROSTER_KEY);
  storage.remove(LEGACY_OWNER_KEY);
  storage.remove(LEGACY_SAVED_FLAG_KEY);
}

/** Reads the bare owner string the old code stored (not JSON). */
function legacyAwareStorage(storage: SlotStorage): SlotStorage {
  return {
    ...storage,
    read(key) {
      if (key !== LEGACY_OWNER_KEY) return storage.read(key);
      try {
        const value = localStorage.getItem(key);
        return value && value.length > 0 ? value : null;
      } catch {
        return null;
      }
    },
  };
}

/** What an import sent that the roster route could not store. */
function rosterWriteReport(body: Record<string, unknown>): WriteReport {
  return {
    omitted: [
      ...(body.inventoryOmitted === true ? ["weapons", "artifacts"] : []),
      ...(body.materialsOmitted === true ? ["materials"] : []),
    ],
    weaponsReplaced: body.weaponsReplaced === true,
  };
}

/** An inventory attachment identifies a GOOD import, including on a retry. */
export function rosterTransport(
  transport: SyncTransport,
  importWritten: (
    wire: unknown,
    account: string,
    weapons: InventoryWeapon[],
  ) => void,
  /** Empty once an import's materials are saved: an older failure is over. */
  reportOmitted: (omitted: string[], account: string) => void = () => {},
): SyncTransport {
  return {
    ...transport,
    async write(wire, baseRev, account, attach) {
      const result = await transport.write(wire, baseRev, account, {
        ...attach,
        travelerElements: true,
      });
      if (result.status === "written" && (result.omitted || attach?.materials))
        reportOmitted(result.omitted ?? [], account);
      if (result.status === "written" && attach?.weapons && attach.artifacts) {
        importWritten(
          "wire" in result ? result.wire : wire,
          account,
          // Goals must not count weapons the server doesn't have.
          result.omitted?.includes("weapons") || result.weaponsReplaced
            ? []
            : (attach.weapons as InventoryWeapon[]),
        );
      }
      return result;
    },
  };
}

const offlineTransport: SyncTransport = {
  read: async () => ({ status: "error", message: "unavailable" }),
  write: async () => ({ status: "error", message: "unavailable" }),
};

/**
 * Weapons and artifacts share the roster's server row but are cached apart
 * from it, so load them again whenever that row moves. Unsent edits keep the
 * bag they came with until they are sent or answered.
 */
export function watchInventoryRevision(
  view: SyncedDoc<RosterDoc>["view"],
): () => void {
  let seen: { account: string | null; rev: string | null } | null = null;
  return view.subscribe(({ ready, account, rev, dirty }) => {
    if (!ready) return;
    // The first copy seen is the baseline even when unsent, or a tab opened
    // with unsent edits would miss the first move.
    if (seen?.account !== account) {
      seen = { account, rev };
      return;
    }
    if (dirty || seen.rev === rev) return;
    seen = { account, rev };
    expireRosterInventory();
  });
}

let instance: SyncedDoc<RosterDoc> | null = null;
type GuestImport = { roster: RosterDoc; weapons: InventoryWeapon[] };
let guestImport: GuestImport | null = null;

/** An import that waits for the player's answer. Its goals move after that. */
export function rememberGuestImport(waiting: GuestImport): void {
  guestImport = waiting;
}

/** This tab's roster document. Server renders get a fresh, inert one. */
export function rosterSync(): SyncedDoc<RosterDoc> {
  if (typeof window === "undefined") {
    return createSyncedDoc(rosterDocSpec, {
      storage: memorySlotStorage(),
      transport: offlineTransport,
    });
  }
  if (!instance) {
    const browser = browserSlotStorage();
    const storage = guestRosterStorage(browser);
    const pending = migrateLegacyRoster(legacyAwareStorage(storage));
    const transport = fetchTransport(
      rosterDocSpec.endpoint,
      rosterDocSpec.field,
      rosterWriteReport,
    );
    instance = createSyncedDoc(rosterDocSpec, {
      storage: pending
        ? retainUntilStored(storage, pending.key, pending.slot, () =>
            clearLegacyRosterKeys(storage),
          )
        : storage,
      transport: rosterTransport(
        transport,
        (wire, account, weapons) => {
          const goals = goalsSync();
          if (get(goals.view).account !== account) return;
          void updateGoalsFromRoster(
            parseRosterDoc(wire),
            weapons,
            goals,
          ).catch((err: unknown) => {
            console.error("Updating goals after GOOD import:", err);
          });
        },
        (omitted, account) => {
          if (instance && get(instance.view).account === account)
            importProblem.set(problemOf(omitted));
        },
      ),
    });
    let owner: string | null | undefined;
    instance.view.subscribe(({ ready, account }) => {
      if (!ready) return;
      if (owner === account) return;
      owner = account;
      importProblem.set("");
      setInventoryAccount(account, browser);
    });
    watchInventoryRevision(instance.view);
  }
  return instance;
}

let fedJson = "";

/**
 * Publish the active account's roster to the stores pages read. Waits until
 * the session is known, so pages never see a placeholder roster first.
 */
export function feedRosterStores(
  characters: Character[],
  view: SyncView<RosterDoc>,
): void {
  if (!view.ready) return;
  const json = JSON.stringify([characters, view.account, view.data]);
  if (json !== fedJson || !get(charactersHydrated)) {
    fedJson = json;
    charactersOwned.set(rosterOwnedFrom(characters, view.data));
  }
  showRosterSetup.set(
    needsRosterSetup({
      hasSavedRoster: view.data.length > 0,
      status: view.status,
    }),
  );
  // A new device has no local rows until the account read returns.
  const failed = view.status === "offline" && view.data.length === 0;
  rosterLoadFailed.set(failed);
  charactersHydrated.set(
    !failed && (view.data.length > 0 || view.status !== "loading"),
  );
}

/**
 * Show the conflict popup whenever the roster asks, and answer the document
 * with the choice. "Dismiss" leaves the question open: this device's copy
 * stays unsent, and the next Save answers it. A failed upload reopens the
 * popup with the error.
 */
export function watchRosterConflicts(
  characters: () => Character[],
): () => void {
  const sync = rosterSync();
  /** Account + server copy already prompted, while that conflict is still open. */
  let shown = "";

  async function ask(view: SyncView<RosterDoc>) {
    const remote = view.remote;
    if (!remote) return;
    const choice = await promptRosterSyncConflict(
      rosterOwnedFrom(characters(), view.data),
      rosterOwnedFrom(characters(), remote),
      null,
      { savedCopy: view.remoteSource === "device" },
    );
    if (get(sync.view).account !== view.account) return;
    // Answered elsewhere while the popup was up (a Save, a refresh that
    // found the copies equal): neither side applies, and the inventory
    // cache stays.
    if (get(sync.view).status !== "ask") return;
    if (choice === "use-cloud") {
      // The cache has no roster-copy key. The import bag must not stay
      // beside the copy the user just chose.
      if (view.account === null) guestImport = null;
      clearRosterInventory();
      const resolve = () => sync.resolve("remote", remote);
      await (view.account === null
        ? useSavedGuestInventory(resolve)
        : resolve());
      return;
    }
    if (choice !== "upload-local") return;
    let result = await sync.resolve("local", remote);

    if (result.status === "local" && guestImport) {
      const accepted = guestImport;
      guestImport = null;
      if (!result.stored) {
        importProblem.set(IMPORT_NOT_STORED);
        return;
      }
      if (
        get(sync.view).account === null &&
        rosterDocSpec.equal(view.data, accepted.roster)
      ) {
        await updateGoalsFromRoster(accepted.roster, accepted.weapons);
      }
    }
    while (
      result.status === "unsent" &&
      result.account === get(sync.view).account
    ) {
      const retry = await promptRosterSyncConflict(
        rosterOwnedFrom(characters(), get(sync.view).data),
        [],
        result.error,
        { uploadRetry: true },
      );
      if (retry !== "upload-local") return;
      if (get(sync.view).account !== view.account) return;
      result = await sync.commit(get(sync.view).data);
    }
  }

  let account: string | null | undefined;
  return sync.view.subscribe((view) => {
    if (view.account !== account) {
      account = view.account;
      shown = "";
      cancelRosterSyncConflict();
    }
    // Dedup only while this conflict is still unanswered. Once status
    // leaves `ask`, the same server copy must be able to ask again.
    if (view.status !== "ask") {
      shown = "";
      // The question is gone, so its popup is stale. The upload-retry popup
      // belongs to an unsent save, not a question, and stays.
      if (!get(rosterSyncConflict)?.uploadRetry) cancelRosterSyncConflict();
      return;
    }
    if (!view.remote) return;
    const key = JSON.stringify([view.account, view.data, view.remote]);
    if (key === shown) return;
    shown = key;
    void ask(view);
  });
}
