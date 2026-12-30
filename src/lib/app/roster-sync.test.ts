/**
 * Roster synced document: entry parsing, catalog join, and the one-time
 * move from the old `charactersOwned` key.
 *
 * Run: pnpm exec tsx --test src/lib/app/roster-sync.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  charactersHydrated,
  charactersOwned,
  showRosterSetup,
  rosterLoadFailed,
} from "#lib/stores/roster.js";
import { prng } from "#lib/testing/prng.js";
import { get, writable } from "svelte/store";
import type { Character, CharacterOwned } from "../definitions.ts";
import { memorySlotStorage, retainUntilStored } from "../sync/storage.ts";
import {
  parseRosterDoc,
  rosterDocOf,
  rosterDocSpec,
  rosterOwnedFrom,
} from "../sync/roster-doc.ts";
import { createSyncedDoc } from "../sync/synced-doc.ts";
import {
  getRosterWeaponsCached,
  setRosterInventory,
} from "./roster-inventory.ts";
import {
  feedRosterStores,
  clearLegacyRosterKeys,
  migrateLegacyRoster,
  rosterTransport,
  watchInventoryRevision,
} from "./roster-sync.ts";

const character = (name_id: string, released_at = "2020-09-28") =>
  ({ name_id, name: name_id, released_at }) as unknown as Character;

type Slot = { data: { name_id: string }[]; dirty: boolean };

describe("parseRosterDoc", () => {
  it("keeps synced fields only, sorted, from the old full-row cache", () => {
    const doc = parseRosterDoc([
      { name_id: "Zhongli", isOwned: true, rarity: 5, element: "Geo" },
      { id: "Albedo", isOwned: false },
      { name_id: "Bad" },
      "junk",
    ]);
    assert.deepEqual(doc, [
      { name_id: "Albedo", isOwned: false, progress: null },
      { name_id: "Zhongli", isOwned: true, progress: null },
    ]);
  });

  it("ignores order when comparing", () => {
    const a = [
      { name_id: "B", isOwned: true, progress: null },
      { name_id: "A", isOwned: false, progress: null },
    ];
    assert.equal(rosterDocSpec.equal(a, [...a].reverse()), true);
  });
});

describe("rosterDocOf", () => {
  it("keeps stored entries the draft's catalog does not cover", () => {
    const doc = rosterDocOf(
      [{ name_id: "Albedo", isOwned: false } as CharacterOwned],
      [
        { name_id: "Zhongli", isOwned: true, progress: null },
        { name_id: "Albedo", isOwned: true, progress: null },
      ],
    );
    assert.deepEqual(doc, [
      { name_id: "Albedo", isOwned: false, progress: null },
      { name_id: "Zhongli", isOwned: true, progress: null },
    ]);
  });
});

describe("rosterOwnedFrom", () => {
  it("starts empty and preserves every saved roster, including partial saves", () => {
    const rng = prng(132);
    for (let i = 0; i < 150; i++) {
      const catalog = Array.from({ length: 1 + rng.int(25) }, (_, n) =>
        character(
          "Hero" + n,
          ["2020-01-01", new Date(Date.now() - 86400000).toISOString(), ""][
            rng.int(3)
          ],
        ),
      );
      const saved = catalog
        .filter(() => rng.int(2))
        .map((c) => ({
          name_id: c.name_id,
          isOwned: !!rng.int(2),
          progress: null,
        }));
      for (const doc of [[], saved]) {
        const expected = catalog.map(
          (c) =>
            doc.find((row) => row.name_id === c.name_id)?.isOwned ??
            (doc.length > 0 && c.released_at === "2020-01-01"),
        );
        const joined = rosterOwnedFrom(catalog, doc);
        assert.deepEqual(
          joined.map((c) => c.isOwned),
          expected,
        );
        const edited = joined.map((c, n) =>
          n === 0 ? { ...c, isOwned: true } : c,
        );
        const reloaded = rosterOwnedFrom(catalog, rosterDocOf(edited, doc));
        assert.deepEqual(reloaded, edited);
      }
    }
  });

  it("joins stored entries onto the catalog; unconfigured rows default", () => {
    const owned = rosterOwnedFrom(
      [
        character("Albedo"),
        character("Zhongli"),
        character("Brand", new Date(Date.now() - 5 * 86_400_000).toISOString()),
      ],
      [{ name_id: "Albedo", isOwned: false, progress: null }],
    );
    assert.deepEqual(
      owned.map((c) => [c.name_id, c.isOwned]),
      [
        ["Albedo", false],
        ["Zhongli", true],
        ["Brand", false],
      ],
    );
  });
});

describe("migrateLegacyRoster", () => {
  const legacy = [{ name_id: "Albedo", isOwned: true }];

  it("moves an unstamped roster into the guest slot as saved", () => {
    const storage = memorySlotStorage();
    storage.write("charactersOwned", legacy);
    storage.write("hasSavedRoster", true);
    migrateLegacyRoster(storage);
    const slot = storage.read("lk:roster:guest") as Slot;
    assert.deepEqual(
      slot.data.map((e) => e.name_id),
      ["Albedo"],
    );
    assert.equal(slot.dirty, false);
    assert.equal(storage.read("charactersOwned"), null);
    assert.equal(storage.read("hasSavedRoster"), null);
  });

  it("gives a stamped roster to its owner, unsent", () => {
    const storage = memorySlotStorage();
    storage.write("charactersOwned", legacy);
    storage.write("rosterOwnerUserId", "u1");
    migrateLegacyRoster(storage);
    const slot = storage.read("lk:roster:u1") as Slot;
    assert.equal(slot.dirty, true);
    assert.equal(storage.read("lk:roster:guest"), null);
    assert.equal(storage.read("rosterOwnerUserId"), null);
  });

  it("adds legacy characters an existing slot does not already contain", () => {
    const storage = memorySlotStorage();
    storage.write("lk:roster:guest", {
      v: 1,
      data: [{ name_id: "Zhongli", isOwned: true, progress: null }],
    });
    storage.write("charactersOwned", legacy);
    migrateLegacyRoster(storage);
    assert.deepEqual(
      (storage.read("lk:roster:guest") as Slot).data.map(
        (entry) => entry.name_id,
      ),
      ["Albedo", "Zhongli"],
    );
    assert.equal(storage.read("charactersOwned"), null);
  });

  it("replaces a stored value that is not a roster", () => {
    const storage = memorySlotStorage();
    storage.write("lk:roster:guest", { not: "a roster" });
    storage.write("charactersOwned", legacy);
    migrateLegacyRoster(storage);
    assert.deepEqual(
      (storage.read("lk:roster:guest") as Slot).data.map(
        (entry) => entry.name_id,
      ),
      ["Albedo"],
    );
    assert.equal(storage.read("charactersOwned"), null);
  });

  it("keeps the old keys when the slot cannot be stored", () => {
    const storage = memorySlotStorage();
    storage.write("charactersOwned", legacy);
    storage.failWrites = true;
    const pending = migrateLegacyRoster(storage);
    assert.equal(pending?.key, "lk:roster:guest");
    assert.equal(storage.read("lk:roster:guest"), null);
    assert.notEqual(storage.read("charactersOwned"), null);
  });

  it("shows the unstored roster so a later save does not replace it with empty", async () => {
    const storage = memorySlotStorage();
    storage.write("charactersOwned", legacy);
    storage.failWrites = true;
    const pending = migrateLegacyRoster(storage);
    assert.ok(pending);
    const doc = createSyncedDoc(rosterDocSpec, {
      storage: retainUntilStored(storage, pending.key, pending.slot, () =>
        clearLegacyRosterKeys(storage),
      ),
      transport: {
        read: async () => ({ status: "error", message: "unavailable" }),
        write: async () => ({ status: "error", message: "unavailable" }),
      },
    });
    doc.setAccount(null);
    assert.deepEqual(
      get(doc.view).data.map((entry) => entry.name_id),
      ["Albedo"],
    );
    storage.failWrites = false;
    await doc.commit(get(doc.view).data);
    assert.deepEqual(
      (storage.read("lk:roster:guest") as Slot).data.map(
        (entry) => entry.name_id,
      ),
      ["Albedo"],
    );
    assert.equal(storage.read("charactersOwned"), null);
    storage.write("lk:roster:guest", {
      v: 1,
      data: [],
      dirty: false,
      server: { state: "unseen" },
    });
    migrateLegacyRoster(storage);
    assert.deepEqual((storage.read("lk:roster:guest") as Slot).data, []);
    doc.dispose();
  });
});

describe("watchInventoryRevision", () => {
  it("drops the cached bag only when a clean copy moves", () => {
    const base = {
      ready: true,
      account: "u" as string | null,
      data: [],
      rev: "r1" as string | null,
      status: "synced" as const,
      dirty: false,
      unstored: false,
      error: null,
      remote: null,
      remoteSource: null,
    };
    const view = writable(base);
    const stop = watchInventoryRevision(view);
    const cached = () => getRosterWeaponsCached() !== null;
    const fill = () => setRosterInventory({ weapons: [] });

    fill();
    view.set({ ...base });
    assert.equal(cached(), true, "same revision");
    view.set({ ...base, rev: "r2", dirty: true });
    assert.equal(cached(), true, "unsent edits keep their bag");
    view.set({ ...base, rev: "r2" });
    assert.equal(cached(), false, "the row moved");

    fill();
    view.set({ ...base, account: "other", rev: "r9" });
    assert.equal(cached(), true, "the layout clears on account change");
    stop();

    // A tab opened with unsent edits still notices the first move.
    const opened = writable({ ...base, dirty: true });
    const stopOpened = watchInventoryRevision(opened);
    fill();
    opened.set({ ...base, rev: "r2", dirty: true });
    assert.equal(cached(), true);
    opened.set({ ...base, rev: "r2" });
    assert.equal(cached(), false, "moved while the edits were unsent");
    stopOpened();
  });
});

it("updates goals only when the imported copy is accepted", async () => {
  const imported = [{ name_id: "Bennett", isOwned: true }];
  const accepted: unknown[] = [];
  const canonical = [...imported, { name_id: "PlayerBoy", isOwned: true }];
  let conflict = true;
  const transport = rosterTransport(
    {
      read: async () => ({ status: "error", message: "unexpected read" }),
      write: async (_wire, _rev, _account, attach) => {
        assert.equal(attach?.travelerElements, true);
        return conflict
          ? { status: "conflict", wire: [], rev: "2" }
          : { status: "written", rev: "3", wire: canonical };
      },
    },
    (wire, account, weapons) => accepted.push({ wire, account, weapons }),
  );
  const weapons = [{ key: "FavoniusSword", level: 70, ascension: 4 }];
  const bag = { weapons, artifacts: [] };
  await transport.write(imported, "1", "player", bag);
  assert.deepEqual(accepted, []);
  conflict = false;
  await transport.write([], "2", "player");
  assert.deepEqual(accepted, []);
  await transport.write(imported, "2", "player", bag);
  assert.deepEqual(accepted, [{ wire: canonical, account: "player", weapons }]);
});

it("leaves out weapons the server does not have, so no goal moves from them", async () => {
  const weapons = [{ key: "FavoniusSword", level: 70, ascension: 4 }];
  for (const [omitted, passed, weaponsReplaced] of [
    [["weapons", "artifacts"], []],
    [["materials"], weapons],
    [undefined, weapons],
    [undefined, [], true],
  ] as const) {
    const accepted: unknown[] = [];
    const transport = rosterTransport(
      {
        read: async () => ({ status: "error", message: "unexpected read" }),
        write: async () => ({
          status: "written",
          rev: "2",
          ...(omitted ? { omitted: [...omitted] } : {}),
          ...(weaponsReplaced ? { weaponsReplaced } : {}),
        }),
      },
      (_wire, _account, bag) => accepted.push(bag),
    );
    await transport.write([], "1", "player", { weapons, artifacts: [] });
    assert.deepEqual(accepted, [passed], `omitted ${omitted}`);
  }
});

it("waits for an uncached account read before treating zero characters as final", () => {
  const catalog = [character("Albedo")];
  const base = {
    ready: true,
    account: null as string | null,
    data: [] as ReturnType<typeof parseRosterDoc>,
    rev: null,
    dirty: false,
    unstored: false,
    error: null,
    remote: null,
    remoteSource: null,
  };
  feedRosterStores(catalog, { ...base, status: "local" });
  assert.equal(get(showRosterSetup), true);
  const account = { ...base, account: "alice" };
  feedRosterStores(catalog, { ...account, status: "loading" });
  assert.equal(get(showRosterSetup), false);
  assert.equal(get(charactersHydrated), false);
  feedRosterStores(catalog, { ...account, status: "offline" });
  assert.equal(
    get(charactersHydrated),
    false,
    "a failed first read is not an empty roster",
  );
  assert.equal(get(showRosterSetup), false);
  assert.equal(get(rosterLoadFailed), true);
  const saved = {
    ...account,
    data: parseRosterDoc([{ name_id: "Albedo", isOwned: true }]),
  };
  for (const status of ["synced", "loading", "offline"] as const) {
    feedRosterStores(catalog, { ...saved, status });
    assert.equal(get(rosterLoadFailed), false);
    assert.equal(get(charactersHydrated), true);
    assert.equal(get(charactersOwned)[0]?.isOwned, true);
    assert.equal(get(showRosterSetup), false);
  }
  feedRosterStores(catalog, { ...account, status: "synced" });
  assert.equal(get(charactersHydrated), true);
  assert.equal(get(showRosterSetup), true);
});
