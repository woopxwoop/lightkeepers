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
  useSavedGuestInventory,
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

describe("a guest's saved copy that storage refused", () => {
  it("shows and removes its own amounts, not the other copy's", async () => {
    const storage = memorySlotStorage();
    const slots = guestRosterStorage(storage);
    const other = { ...SAVED, materials: { "202": 9 } };
    const data = (name_id: string) => [{ name_id, isOwned: true }];
    const importAs = (saved: SavedMaterials, slot: object) =>
      saveGuestInventory({ weapons: [], artifacts: [], materials: saved }, () =>
        slots.write("lk:roster:guest", slot),
      );
    setInventoryAccount(null, storage);
    importAs(SAVED, { data: data("Bennett") });
    importAs(other, {
      data: data("Yelan"),
      ask: { source: "device", remote: data("Bennett") },
    });
    const owned = createOwnedMaterials();
    await owned.open(null);
    assert.deepEqual(get(owned.view).saved, other);
    storage.failWrites = true;
    useSavedGuestInventory(() =>
      slots.write("lk:roster:guest", { data: data("Bennett") }),
    );
    storage.failWrites = false;
    await owned.open(null);
    assert.deepEqual(get(owned.view).saved, SAVED);
    await owned.remove();
    assert.equal(loadGuestMaterials(), null);
    const amounts = [...storage.entries.values()].join();
    assert.ok(amounts.includes('"202":9'));
    assert.ok(!amounts.includes('"202":5'));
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
  const NEWER: SavedMaterials = {
    materials: { "202": 9 },
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  /** The route's rules. A `lost` method does its work, then the reply fails. */
  function server() {
    const state = {
      materials: SAVED.materials as SavedMaterials["materials"] | null,
      updatedAt: SAVED.updatedAt,
      lost: [] as string[],
    };
    mock.method(console, "error", () => {});
    mock.method(
      globalThis,
      "fetch",
      async (_url: string, init: RequestInit) => {
        const body = init.body ? JSON.parse(String(init.body)) : {};
        if (body.updatedAt === state.updatedAt) {
          if (init.method === "DELETE") state.materials = null;
          else state.materials ??= body.materials;
        }
        if (state.lost.includes(init.method!)) throw new TypeError("lost");
        const { materials, updatedAt } = state;
        return Response.json({
          account: "a",
          saved: materials && { materials, updatedAt },
          removedAt: materials ? null : updatedAt,
        });
      },
    );
    return state;
  }
  async function opened() {
    const owned = createOwnedMaterials();
    await owned.open("a");
    const shows = (saved: unknown, removed: unknown, error = "") =>
      assert.deepEqual(get(owned.view), {
        saved,
        removed,
        error,
        busy: false,
        status: "loaded",
      });
    return { ...owned, shows };
  }

  it("offers Undo when only the reply was lost", async () => {
    const now = server();
    const owned = await opened();
    now.lost = ["DELETE"];
    await owned.remove();
    owned.shows(null, SAVED);
    await owned.undo();
    owned.shows(SAVED, null);
  });

  it("still offers Undo when the next read fails too", async () => {
    const now = server();
    const owned = await opened();
    now.lost = ["DELETE", "GET"];
    await owned.remove();
    owned.shows(SAVED, null, "Couldn't remove them. Try again.");
    now.lost = [];
    await owned.remove();
    owned.shows(null, SAVED);
  });

  it("leaves newer amounts alone, and shows them", async () => {
    const now = server();
    const owned = await opened();
    Object.assign(now, NEWER, { lost: ["DELETE"] });
    await owned.remove();
    owned.shows(NEWER, null);
  });

  it("offers no Undo for amounts that were replaced and removed", async () => {
    const now = server();
    const owned = await opened();
    Object.assign(now, NEWER, { materials: null });
    await owned.remove();
    owned.shows(null, null);
  });

  it("withdraws Undo once another device removed newer amounts", async () => {
    const now = server();
    const owned = await opened();
    await owned.remove();
    owned.shows(null, SAVED);
    Object.assign(now, NEWER, { materials: null });
    await owned.undo();
    owned.shows(null, null);
    assert.equal(now.materials, null);
  });

  it("doesn't claim there are none when the first read fails", async () => {
    let down = true;
    const owned = createOwnedMaterials(() => ({
      load: async () => {
        if (down) throw new Error("down");
        return { saved: null, removedAt: null };
      },
      remove: () => Promise.reject(new Error("unused")),
      restore: () => Promise.reject(new Error("unused")),
    }));
    const status = () => get(owned.view).status;
    assert.equal(status(), "loading");
    await owned.open("a");
    assert.equal(status(), "failed");
    down = false;
    await owned.open("a");
    assert.equal(status(), "loaded");
    down = true;
    await owned.open("a");
    assert.equal(status(), "loaded", "what was read still stands");
    await owned.open("b");
    assert.equal(status(), "failed", "nothing is known about another account");
  });

  it("refuses another account's reply", async () => {
    server();
    await assert.rejects(accountSource("b").load());
  });
});
