import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { get } from "svelte/store";
import type { SavedMaterials } from "../planner/saved-materials.ts";
import { memorySlotStorage } from "../sync/storage.ts";
import {
  accountSource,
  amountsFrom,
  createOwnedMaterials,
} from "./owned-materials.ts";
import {
  guestRosterStorage,
  loadGuestMaterials,
  saveGuestInventory,
  setInventoryAccount,
} from "./roster-inventory.ts";

const SAVED: SavedMaterials = {
  materials: { "202": 5 },
  updatedAt: "2026-01-01T00:00:00.000Z",
};

afterEach(() => mock.restoreAll());

describe("amountsFrom", () => {
  it("counts calendar days, not 24 hours", () => {
    const now = new Date(2026, 2, 10, 1);
    const at = (day: number, hour: number) =>
      amountsFrom(new Date(2026, 2, day, hour).toISOString(), now);
    assert.equal(at(10, 0), "From today");
    assert.equal(at(9, 23), "From yesterday");
    assert.equal(at(8, 23), "From 2 days ago");
    // A server clock slightly ahead.
    assert.equal(at(11, 0), "From today");
  });
});

describe("a guest's Undo", () => {
  it("never reaches the bag of another roster", async () => {
    const storage = memorySlotStorage();
    const slots = guestRosterStorage(storage);
    const importAs = (name_id: string, saved?: SavedMaterials) =>
      saveGuestInventory(
        {
          weapons: [],
          artifacts: [],
          ...(saved ? { materials: saved } : {}),
        },
        () =>
          slots.write("lk:roster:guest", {
            data: [{ name_id, isOwned: true }],
            // Made from an older roster than the stored one.
            ...(saved ? {} : { ask: { source: "device", remote: [] } }),
          }),
      );
    setInventoryAccount(null, storage);
    importAs("Bennett", SAVED);
    const owned = createOwnedMaterials();
    await owned.open(null);
    await owned.remove();
    assert.deepEqual(get(owned.view).removed, SAVED);
    importAs("Yelan");
    await owned.undo();
    assert.equal(loadGuestMaterials(), null);
    assert.equal(get(owned.view).removed, null);
    setInventoryAccount("a", storage);
  });
});

describe("a guest import without materials", () => {
  it("keeps the saved amounts when its weapons don't fit", () => {
    const disk = memorySlotStorage();
    let tight = false;
    const storage = {
      ...disk,
      write: (key: string, value: unknown) =>
        tight && JSON.stringify(value).includes('"weapons"')
          ? false
          : disk.write(key, value),
    };
    const slots = guestRosterStorage(storage);
    const importAs = (level: number, saved?: SavedMaterials) =>
      saveGuestInventory(
        { weapons: [], artifacts: [], ...(saved ? { materials: saved } : {}) },
        () =>
          slots.write("lk:roster:guest", {
            data: [{ name_id: "Bennett", isOwned: true, level }],
          }),
      );
    setInventoryAccount(null, storage);
    importAs(1, SAVED);
    tight = true;
    const { result, gearStored } = importAs(2);
    assert.deepEqual([result, gearStored], [true, false]);
    assert.deepEqual(loadGuestMaterials(), SAVED);
    setInventoryAccount("a", storage);
  });
});

describe("an account's Remove", () => {
  it("offers no Undo when nothing was there to remove", async () => {
    let loads = 0;
    mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        if (init.method === "DELETE") return Response.json({ removed: null });
        loads += 1;
        return Response.json({ account: "a", saved: SAVED });
      },
    );
    const owned = createOwnedMaterials();
    await owned.open("a");
    await owned.remove();
    const { saved, removed, error } = get(owned.view);
    assert.deepEqual([loads, saved, removed, error], [1, null, null, ""]);
  });

  it("offers Undo when only the reply was lost", async () => {
    let stored: SavedMaterials | null = SAVED;
    mock.method(console, "error", () => {});
    mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        if (init.method === "GET")
          return Response.json({ account: "a", saved: stored });
        assert.deepEqual(JSON.parse(String(init.body)), { account: "a" });
        stored = null;
        throw new TypeError("connection lost");
      },
    );
    const owned = createOwnedMaterials();
    await owned.open("a");
    await owned.remove();
    const { saved, removed, error } = get(owned.view);
    assert.deepEqual([saved, removed, error], [null, SAVED, ""]);
  });

  it("refuses another account's reply", async () => {
    mock.method(globalThis, "fetch", async () =>
      Response.json({ account: "b", saved: SAVED }),
    );
    await assert.rejects(accountSource("a").load());
  });
});
