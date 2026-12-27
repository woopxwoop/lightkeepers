import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { memorySlotStorage } from "#lib/sync/storage.js";
import { prng } from "#lib/testing/prng.js";
import {
  setInventoryAccount,
  saveGuestInventory,
  clearRosterInventory,
  expireRosterInventory,
  getRosterWeaponsCached,
  getRosterArtifactsCached,
  loadRosterArtifacts,
  loadRosterWeapons,
  setRosterInventory,
} from "./roster-inventory.ts";

afterEach(() => {
  clearRosterInventory();
  mock.restoreAll();
});

describe("roster inventory fetch generations", () => {
  it("ignores a weapons fetch after clearRosterInventory", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    mock.method(globalThis, "fetch", () => fetchPromise);

    const pending = loadRosterWeapons();
    clearRosterInventory();
    resolveFetch(
      new Response(JSON.stringify({ weapons: [{ key: "StaffOfHoma" }] }), {
        status: 200,
      }),
    );
    const rows = await pending;
    assert.deepEqual(rows, []);
    assert.equal(getRosterWeaponsCached(), null);
  });

  it("ignores a weapons fetch after setRosterInventory seed", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    mock.method(globalThis, "fetch", () => fetchPromise);

    const pending = loadRosterWeapons();
    setRosterInventory({
      weapons: [
        {
          key: "Seeded",
          level: 1,
          ascension: 0,
          refinement: 1,
          location: "",
          lock: false,
        },
      ],
    });
    resolveFetch(
      new Response(
        JSON.stringify({
          weapons: [
            {
              key: "Stale",
              level: 90,
              ascension: 6,
              refinement: 1,
              location: "",
              lock: false,
            },
          ],
        }),
        { status: 200 },
      ),
    );
    await pending;
    assert.equal(getRosterWeaponsCached()?.[0]?.key, "Seeded");
  });

  it("ignores an artifacts fetch after clearRosterInventory", async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    mock.method(globalThis, "fetch", () => fetchPromise);

    const pending = loadRosterArtifacts();
    clearRosterInventory();
    resolveFetch(
      new Response(JSON.stringify({ artifacts: [{ setKey: "X" }] }), {
        status: 200,
      }),
    );
    const rows = await pending;
    assert.deepEqual(rows, []);
    assert.equal(getRosterArtifactsCached(), null);
  });

  it("expireRosterInventory gives a load already running the new copy", async () => {
    const answers: ((keys: string[]) => void)[] = [];
    mock.method(
      globalThis,
      "fetch",
      () =>
        new Promise<Response>((resolve) => {
          answers.push((keys) =>
            resolve(
              Response.json({
                weapons: keys.map((key) => ({ key, location: "" })),
              }),
            ),
          );
        }),
    );
    const pending = loadRosterWeapons();
    expireRosterInventory();
    assert.equal(answers.length, 2);
    answers[0]!(["Old"]);
    answers[1]!(["New"]);
    assert.deepEqual(
      (await pending).map((w) => w.key),
      ["New"],
    );
    assert.equal(getRosterWeaponsCached()?.[0]?.key, "New");
  });

  it("expireRosterInventory loads again only what was loaded", async () => {
    const urls: string[] = [];
    mock.method(globalThis, "fetch", async (url: string) => {
      urls.push(url);
      const key = `Copy${urls.length}`;
      return Response.json({ weapons: [{ key, location: "" }] });
    });
    expireRosterInventory();
    assert.deepEqual(urls, []);

    await loadRosterWeapons();
    expireRosterInventory();
    // Before anyone asks: the planner only reads the cache from here on.
    assert.deepEqual(urls, ["/api/roster/weapons", "/api/roster/weapons"]);
    await loadRosterWeapons();
    assert.equal(getRosterWeaponsCached()?.[0]?.key, "Copy2");
    assert.equal(getRosterArtifactsCached(), null);
  });

  it("expireRosterInventory retries a slice whose last reload failed", async () => {
    let calls = 0;
    mock.method(globalThis, "fetch", async () => {
      calls += 1;
      if (calls === 2) return new Response(null, { status: 500 });
      return Response.json({ weapons: [{ key: "Back", location: "" }] });
    });
    await loadRosterWeapons();
    expireRosterInventory();
    await assert.rejects(loadRosterWeapons());
    expireRosterInventory();
    assert.equal(calls, 3);
    await loadRosterWeapons();
    assert.equal(getRosterWeaponsCached()?.[0]?.key, "Back");
  });
});

it("only the latest guest import survives reload and account switches", async () => {
  const storage = memorySlotStorage();
  const random = prng(713);
  mock.method(globalThis, "fetch", async () =>
    Response.json({ weapons: [{ key: "Account" }], artifacts: [] }),
  );
  for (let i = 0; i < 50; i++) {
    const gear = {
      weapons: Array.from({ length: random.int(5) }, () => ({
        key: "Guest" + random.int(999),
        level: 1,
        ascension: 0,
        refinement: 1,
        location: "",
        lock: false,
      })),
      artifacts: Array.from({ length: random.int(4) }, () => ({
        setKey: "Guest" + random.int(999),
        slotKey: "flower" as const,
        level: 0,
        rarity: 5,
        mainStatKey: "hp",
        location: "",
        lock: false,
        substats: [],
      })),
    };
    setInventoryAccount(null, storage);
    storage.failWrites = random.int(5) === 0;
    assert.equal(saveGuestInventory(gear), !storage.failWrites);
    assert.deepEqual(await loadRosterWeapons(), gear.weapons);
    assert.deepEqual(await loadRosterArtifacts(), gear.artifacts);
    clearRosterInventory();
    assert.deepEqual(
      await loadRosterWeapons(),
      storage.failWrites ? [] : gear.weapons,
    );
    assert.deepEqual(
      await loadRosterArtifacts(),
      storage.failWrites ? [] : gear.artifacts,
    );
    setInventoryAccount("alice", storage);
    assert.equal((await loadRosterWeapons())[0]?.key, "Account");
    assert.deepEqual(await loadRosterArtifacts(), []);
    setInventoryAccount(null, storage);
    assert.deepEqual(
      await loadRosterWeapons(),
      storage.failWrites ? [] : gear.weapons,
    );
    assert.deepEqual(
      await loadRosterArtifacts(),
      storage.failWrites ? [] : gear.artifacts,
    );
  }
  setInventoryAccount("alice", storage);
});
