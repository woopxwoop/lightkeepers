import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { memorySlotStorage } from "#lib/sync/storage.js";
import { prng } from "#lib/testing/prng.js";
import {
  setInventoryAccount,
  saveGuestInventory,
  guestRosterStorage,
  useSavedGuestInventory,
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

  it("gives each inventory request a deadline, and can load again after it", async () => {
    const deadline = new AbortController();
    const timeout = mock.method(AbortSignal, "timeout", () => deadline.signal);
    mock.method(
      globalThis,
      "fetch",
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal!.reason as Error),
          ),
        ),
    );
    const pending = [loadRosterWeapons(), loadRosterArtifacts()];
    assert.equal(timeout.mock.callCount(), 2);
    deadline.abort(new Error("too slow"));
    for (const { status } of await Promise.allSettled(pending))
      assert.equal(status, "rejected");
    mock.method(globalThis, "fetch", async () =>
      Response.json({ weapons: [], artifacts: [] }),
    );
    assert.deepEqual(await loadRosterWeapons(), []);
    assert.deepEqual(await loadRosterArtifacts(), []);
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
  let full = false;
  const slots = guestRosterStorage({
    ...storage,
    write: (key, value) =>
      full && key.startsWith("lk:inventory:")
        ? false
        : storage.write(key, value),
  });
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
    full = random.int(5) === 0;
    const write = saveGuestInventory(gear, () =>
      slots.write("lk:roster:guest", {
        data: [{ name_id: "Bennett", isOwned: true }],
      }),
    );
    assert.equal(write.gearStored, !full);
    assert.deepEqual(await loadRosterWeapons(), gear.weapons);
    assert.deepEqual(await loadRosterArtifacts(), gear.artifacts);
    clearRosterInventory();
    assert.deepEqual(await loadRosterWeapons(), full ? [] : gear.weapons);
    assert.deepEqual(await loadRosterArtifacts(), full ? [] : gear.artifacts);
    setInventoryAccount("alice", storage);
    assert.equal((await loadRosterWeapons())[0]?.key, "Account");
    assert.deepEqual(await loadRosterArtifacts(), []);
    setInventoryAccount(null, storage);
    assert.deepEqual(await loadRosterWeapons(), full ? [] : gear.weapons);
    assert.deepEqual(await loadRosterArtifacts(), full ? [] : gear.artifacts);
  }
  setInventoryAccount("alice", storage);
});

it("keeps each conflict side with its own gear and retires only superseded bags", async () => {
  const storage = memorySlotStorage();
  const slots = guestRosterStorage(storage);
  const key = "lk:roster:guest";
  const row = (name_id: string) => [{ name_id, isOwned: true }];
  const save = (id: string, other?: string) =>
    saveGuestInventory(
      {
        weapons: [
          {
            key: id,
            level: 1,
            ascension: 0,
            refinement: 1,
            location: "",
            lock: false,
          },
        ],
        artifacts: [],
      },
      () =>
        slots.write(key, {
          data: row(id),
          ask: other ? { remote: row(other) } : undefined,
        }),
    );
  const reload = async () => {
    setInventoryAccount(null, storage);
    return (await loadRosterWeapons())[0]?.key;
  };
  save("First");
  save("Second", "First");
  assert.equal(await reload(), "Second");
  storage.failWrites = true;
  assert.equal(
    useSavedGuestInventory(() => slots.write(key, { data: row("First") })),
    false,
  );
  assert.equal(await reload(), "Second");
  storage.failWrites = false;
  useSavedGuestInventory(() => slots.write(key, { data: row("First") }));
  assert.equal(await reload(), "First");
  save("Third", "First");
  slots.write(key, { data: row("Third") });
  assert.equal(await reload(), "Third");
  assert.deepEqual(slots.read(key), { data: row("Third") });
  assert.equal(storage.entries.size, 2);
  // Same characters, different gear: Keep my edits must keep the new bag.
  saveGuestInventory({ weapons: [], artifacts: [] }, () =>
    slots.write(key, { data: row("Third"), ask: { remote: row("Third") } }),
  );
  slots.write(key, { data: row("Third") });
  assert.equal(await reload(), undefined);
  slots.write(key, { data: [] });
  assert.equal(storage.entries.size, 1);
  assert.equal(await reload(), undefined);
  setInventoryAccount("alice", storage);
});
