/**
 * Rule: whatever the order of imports, conflicts, retries, sign-outs, removals
 * and Undo, material amounts are only ever saved beside a roster that was made
 * from the import they came with. So a refused import leaves no amounts.
 *
 * Runs the real sync engine, roster spec, guest storage and amounts store.
 * Two tabs of one browser act on accounts `a` and `b` and as a guest, while
 * another device imports into `a`. Requests are refused or lose their replies,
 * and overlap. Browser storage is sometimes full. The amounts table is the plain
 * model that `user-materials.db.test.ts` checks the real SQL against.
 *
 * Every import's amounts hold its number, and every roster its history: the
 * imports it was made from. Also checked: an account's amounts never reach
 * another account, Undo only brings back the account's newest import, a guest
 * sees only amounts that belong to the roster on screen, an accepted import's
 * amounts are saved, an import doesn't bring back amounts removed since, whether
 * it was sent again or its first request stalled, and a guest's file without
 * materials erases none.
 *
 * Not covered: amounts already saved with a roster stay when the player later
 * uploads another device's roster over it, as its weapons and artifacts do. And
 * a file without materials passes on those of an import still waiting before it,
 * even if that one had arrived and its amounts were removed since.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test <this file>`.
 * `FUZZ_COUNT=1` runs every seed and prints how many fail.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import type { Character } from "../definitions.ts";
import {
  parseSavedMaterials,
  type MaterialsState,
  type SavedMaterials,
} from "../planner/saved-materials.ts";
import {
  parseRosterDoc,
  rosterDocOf,
  rosterDocSpec,
  rosterOwnedFrom,
  type RosterDoc,
} from "../sync/roster-doc.ts";
import type { SlotStorage } from "../sync/storage.ts";
import { createSyncedDoc, type SyncedDoc } from "../sync/synced-doc.ts";
import type { SyncTransport } from "../sync/transport.ts";
import { writeImportOnce } from "../server/import-once.ts";
import { prng } from "../testing/prng.ts";
import {
  createOwnedMaterials,
  guestSource,
  type MaterialsSource,
  type OwnedMaterialsStore,
} from "./owned-materials.ts";

type Inventory = typeof import("./roster-inventory.ts");

const RUNS = Number(process.env.FUZZ_RUNS ?? 400);
const STEPS = 70;
const MORA = "202";
const GUEST = "lk:roster:guest";
const NAMES = ["Albedo", "Bennett", "Chongyun"];
const catalog = NAMES.map((name) => ({
  name,
  name_id: name,
  released_at: "2020-09-28",
})) as unknown as Character[];

const parse = (json: string | null | undefined): unknown =>
  json == null ? null : JSON.parse(json);
/** The import some amounts came with. */
const importOf = (saved: SavedMaterials | null | undefined) =>
  saved ? saved.materials[MORA]! : null;

/** One browser. Storage events wait until `deliver`. */
function browserStorage() {
  const entries = new Map<string, string>();
  const listeners = [0, 1].map(
    () => new Set<(key: string, value: unknown) => void>(),
  );
  const events: { tab: number; key: string; json: string | null }[] = [];
  /** `tight`: a bag with weapons no longer fits, but smaller writes do. */
  const disk = { full: false, tight: false };
  const tab = (index: number): SlotStorage => ({
    read: (key) => parse(entries.get(key)),
    write(key, value) {
      const json = JSON.stringify(value);
      if (disk.full || (disk.tight && json.includes('"weapons"'))) return false;
      if (entries.get(key) !== json) {
        entries.set(key, json);
        events.push({ tab: 1 - index, key, json });
      }
      return true;
    },
    remove(key) {
      if (entries.delete(key)) events.push({ tab: 1 - index, key, json: null });
    },
    watch(onChange) {
      listeners[index]!.add(onChange);
      return () => listeners[index]!.delete(onChange);
    },
  });
  const deliver = (index: number) => {
    for (;;) {
      const at = events.findIndex((event) => event.tab === index);
      if (at < 0) return;
      const [event] = events.splice(at, 1);
      for (const listener of listeners[index]!)
        listener(event!.key, parse(event!.json));
    }
  };
  return { entries, disk, tab, deliver };
}

type Tab = {
  inventory: Inventory;
  doc: SyncedDoc<RosterDoc>;
  owned: OwnedMaterialsStore;
  draft: RosterDoc | null;
};

/** Each tab has its own copy of the module, as real tabs do. */
const inventories: Inventory[] = await Promise.all(
  [0, 1].map((n) => import(`./roster-inventory.ts?tab=${n}`)),
);

/** What the runs reached, so a rule can't pass by never being tested. */
const reached = {
  saved: 0,
  undone: 0,
  refusedUndo: 0,
  guest: 0,
  conflicts: 0,
  repeats: 0,
  stalled: 0,
  tight: 0,
};

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const chance = (p: number) => rng.next() < p;
  const log: string[] = [];
  /** The engine catches what a request throws, so the first is kept too. */
  let broken: unknown = null;
  const fail = (message: string): never => {
    try {
      assert.fail(`seed ${seed}: ${message}\n    ${log.join("\n    ")}`);
    } catch (err) {
      broken ??= err;
      throw err;
    }
  };

  let n = 0;
  /** The imports each roster was made from. Every roster is unique. */
  const history = new Map<string, Set<number>>([["", new Set()]]);
  const nameOf = (doc: RosterDoc) =>
    doc
      .filter((entry) => entry.progress)
      .map(
        (e) => `${e.name_id}${e.progress!.level}/${e.progress!.talents.normal}`,
      )
      .join(" ");
  const madeFrom = (doc: RosterDoc) =>
    history.get(nameOf(doc)) ?? fail(`unknown roster [${nameOf(doc)}]`);

  const change = (base: RosterDoc, all: boolean, from?: number): RosterDoc => {
    const one = NAMES[rng.int(NAMES.length)];
    const next = rosterDocOf(
      rosterOwnedFrom(catalog, base).map((c) => {
        if (!all && c.name_id !== one) return c;
        n += 1;
        const progress = {
          level: 1 + (n % 90),
          ascension: 0,
          constellation: 0,
          talents: { normal: 1 + Math.floor(n / 90), skill: 1, burst: 1 },
          weapon: null,
        };
        return { ...c, isOwned: true, progress };
      }),
      base,
    );
    history.set(
      nameOf(next),
      new Set([...madeFrom(base), ...(from ? [from] : [])]),
    );
    return next;
  };

  // ── Server ──────────────────────────────────────────────────────────────
  const net = { mode: "ok" as "ok" | "lost" | "refused" };
  let session: string | null = null;
  let clock = Date.parse("2026-01-01T00:00:00Z");
  const rosters = new Map<string, { roster: RosterDoc; rev: string }>();
  /** Null materials: removed, and only the date is left. */
  const amounts = new Map<
    string,
    { materials: SavedMaterials["materials"] | null; updatedAt: string }
  >();
  /** Each account's newest import with amounts. */
  const newest = new Map<string, number>();
  /** The import whose amounts each account removed, and its imports so far. */
  const removed = new Map<string, number>();
  const savedImports = new Map<string, unknown>();
  /** Import ids whose amounts reached the table. */
  const delivered = new Set<unknown>();
  /** Requests that saved their roster but not yet their amounts. */
  const stalled: (() => void)[] = [];
  const everSaved = new Map([
    ["a", new Set<number>()],
    ["b", new Set<number>()],
  ]);
  const ticks = async () => {
    for (let i = rng.int(6); i > 0; i--) await Promise.resolve();
  };
  const down = { status: "error", message: "network" } as const;

  const store = (account: string, roster: RosterDoc) => {
    const rev = new Date((clock += 1000)).toISOString();
    rosters.set(account, { roster, rev });
    return rev;
  };
  /** The second half of the request, in its own transaction. */
  const storeAmounts = (
    account: string,
    roster: RosterDoc,
    materials: Record<string, number>,
    at: string,
    attachId?: unknown,
  ) => {
    const id = materials[MORA]!;
    if (!madeFrom(roster).has(id))
      fail(`amounts of import ${id} saved with [${nameOf(roster)}]`);
    const now = amounts.get(account);
    if (delivered.has(attachId)) reached.repeats++;
    if (!now || now.updatedAt < at) {
      if (delivered.has(attachId) && removed.get(account) === id)
        fail(`import ${id} came back after Remove`);
      amounts.set(account, { materials, updatedAt: at });
      newest.set(account, id);
    }
    if (attachId !== undefined) delivered.add(attachId);
    everSaved.get(account)!.add(id);
    reached.saved++;
  };
  const transport: SyncTransport = {
    async read() {
      const account = session;
      await ticks();
      if (net.mode === "refused" || account === null) return down;
      const row = rosters.get(account);
      return {
        status: "ok",
        wire: row?.roster ?? null,
        rev: row?.rev ?? null,
        account,
      };
    },
    async write(wire, baseRev, account, attach) {
      await ticks();
      if (net.mode === "refused" || account !== session) return down;
      const row = rosters.get(account);
      if ((row?.rev ?? null) !== baseRev) {
        reached.conflicts++;
        return {
          status: "conflict",
          wire: row?.roster ?? null,
          rev: row?.rev ?? null,
        };
      }
      const roster = parseRosterDoc(wire);
      let rev: string;
      if (!attach) rev = store(account, roster);
      else {
        // The real rule for a repeat. The table has no awaits, so the save
        // below follows its check at once, as one request does under `rev`.
        const columns = await writeImportOnce(
          {
            read: async () => ({
              data: savedImports.get(account) ?? null,
              rev: row?.rev ?? null,
              error: null,
            }),
          },
          {
            userId: account,
            id: attach.attachId as string,
            baseRev,
            columns: {},
            gear: {},
            now: () => clock,
          },
          async (written) => ({
            status: "written" as const,
            rev: "",
            columns: written,
          }),
        );
        assert.ok("columns" in columns);
        if ((rosters.get(account)?.rev ?? null) !== baseRev) {
          const now = rosters.get(account)!;
          return { status: "conflict", wire: now.roster, rev: now.rev };
        }
        if (columns.columns.saved_imports)
          savedImports.set(account, columns.columns.saved_imports);
        rev = store(account, roster);
        const materials = attach.materials as Record<string, number>;
        if (materials) {
          const finish = () =>
            storeAmounts(
              account,
              roster,
              materials,
              columns.savedAt,
              attach.attachId,
            );
          // The browser stops waiting before the server is done.
          if (net.mode === "lost" && chance(0.4)) {
            stalled.push(finish);
            reached.stalled++;
            return down;
          }
          finish();
        }
      }
      const lost = net.mode === "lost";
      await ticks();
      return lost ? down : { status: "written", rev };
    },
  };
  const accountSource = (account: string): MaterialsSource => {
    const request = async <T>(work: () => T): Promise<T> => {
      await ticks();
      if (net.mode === "refused" || account !== session)
        throw new Error("network");
      const lost = net.mode === "lost";
      const result = work();
      await ticks();
      if (lost) throw new Error("network");
      return result;
    };
    const now = (): MaterialsState => {
      const row = amounts.get(account);
      if (!row) return { saved: null, removedAt: null };
      const { materials, updatedAt } = row;
      return materials
        ? { saved: { materials, updatedAt }, removedAt: null }
        : { saved: null, removedAt: updatedAt };
    };
    return {
      load: () => request(now),
      remove: ({ updatedAt }) =>
        request(() => {
          const { saved } = now();
          if (saved?.updatedAt === updatedAt) {
            amounts.set(account, { materials: null, updatedAt });
            removed.set(account, importOf(saved)!);
          }
          return now();
        }),
      restore: (amountsBack) =>
        request(() => {
          const id = importOf(amountsBack)!;
          if (!everSaved.get(account)!.has(id))
            fail(`undo gave ${account} import ${id}, which was never its own`);
          if (now().removedAt !== amountsBack.updatedAt) reached.refusedUndo++;
          else {
            if (newest.get(account) !== id)
              fail(`undo brought back ${id} after ${newest.get(account)}`);
            amounts.set(account, amountsBack);
            removed.delete(account);
            reached.undone++;
          }
          return now();
        }),
    };
  };

  // ── Browser ─────────────────────────────────────────────────────────────
  const { entries, disk, tab: storageOf, deliver } = browserStorage();
  const open = (index: number, account: string | null): Tab => {
    const inventory = inventories[index]!;
    const doc = createSyncedDoc(rosterDocSpec, {
      storage: inventory.guestRosterStorage(storageOf(index)),
      transport,
    });
    const owned = createOwnedMaterials((id) =>
      id === null ? guestSource(inventory) : accountSource(id),
    );
    doc.setAccount(account);
    inventory.setInventoryAccount(account, storageOf(index));
    void owned.open(account);
    return { inventory, doc, owned, draft: null };
  };
  const tabs = [open(0, null), open(1, null)];
  const view = (tab: Tab) => get(tab.doc.view);

  /** What is on this browser's disk for a guest obeys the same rule. */
  const checkGuest = () => {
    if (broken) throw broken;
    const slot = parse(entries.get(GUEST)) as {
      data: unknown;
      bag?: string;
      savedBag?: string;
      ask?: { remote: unknown };
    } | null;
    if (!slot) return;
    const sides = [
      [slot.bag, slot.data],
      [slot.savedBag, slot.ask?.remote],
    ] as const;
    for (const [bag, roster] of sides) {
      const stored = bag ? (parse(entries.get(bag)) as object | null) : null;
      const id = importOf(
        parseSavedMaterials((stored as { materials?: unknown })?.materials),
      );
      if (id === null) continue;
      reached.guest++;
      const doc = parseRosterDoc(roster);
      if (!madeFrom(doc).has(id))
        fail(`guest amounts of import ${id} beside [${nameOf(doc)}]`);
    }
  };

  const save = (tab: Tab, next: RosterDoc, base: RosterDoc, file?: number) => {
    const guest = view(tab).account === null;
    // A third of the files have no materials.
    const materials = file && file % 3 ? { [MORA]: file } : undefined;
    const gear = { weapons: [], artifacts: [] };
    if (file && guest) {
      const updatedAt = new Date((clock += 1000)).toISOString();
      const bag = materials
        ? { ...gear, materials: { materials, updatedAt } }
        : gear;
      const commit = () => tab.doc.commit(next, { basedOn: base });
      const before = importOf(tab.inventory.loadGuestMaterials());
      void tab.inventory.saveGuestInventory(bag, commit).result;
      const slot = parse(entries.get(GUEST)) as { ask?: unknown } | null;
      const after = importOf(tab.inventory.loadGuestMaterials());
      // A tab whose last answer storage refused has dropped the stored roster.
      const own = before !== null && madeFrom(next).has(before);
      if (!materials && own && !slot?.ask) {
        if (disk.tight) reached.tight++;
        if (after !== before)
          fail(`import ${file} had no materials but erased ${before}`);
      }
      return;
    }
    void tab.doc.commit(next, {
      basedOn: base,
      ...(file
        ? { attach: { ...gear, ...(materials ? { materials } : {}) } }
        : {}),
    });
  };
  const answer = (tab: Tab, choice: "local" | "remote") => {
    const { account, remote } = view(tab);
    if (!remote) return;
    // The player chose the import again.
    if (choice === "local" && account !== null) removed.delete(account);
    const resolve = () => tab.doc.resolve(choice, remote);
    void (choice === "remote" && account === null
      ? tab.inventory.useSavedGuestInventory(resolve)
      : resolve());
  };
  const signIn = (account: string | null) => {
    session = account;
    for (const [index, tab] of tabs.entries()) {
      tab.doc.setAccount(account);
      tab.inventory.setInventoryAccount(account, storageOf(index));
      tab.draft = null;
      void tab.owned.open(account);
    }
  };

  let files = 0;
  for (let step = 0; step < STEPS; step++) {
    // Another tab's events arrive before the player gets to this one.
    deliver(0);
    deliver(1);
    const index = rng.int(2);
    const tab = tabs[index]!;
    const v = view(tab);
    const seen = v.account === null && tab.inventory.loadGuestMaterials();
    if (seen && !v.remote && !madeFrom(v.data).has(importOf(seen)!))
      fail(`tab${index} shows import ${importOf(seen)} beside another roster`);
    const where = `tab${index}(${v.account ?? "guest"})`;
    const roll = rng.int(100);
    if (roll < 4 && v.account !== null && !v.dirty && !v.remote) {
      // The start of a repeat, which chance alone rarely reaches.
      net.mode = "lost";
      const file = (files += files % 3 === 2 ? 2 : 1);
      log.push(`${where} imports ${file}, and the reply is lost`);
      save(tab, change(v.data, true, file), v.data, file);
      await tab.doc.idle();
      net.mode = "ok";
      const remove = async () => {
        await tab.owned.open(v.account);
        log.push(`${where} removes ${importOf(get(tab.owned.view).saved)}`);
        await tab.owned.remove();
      };
      const late = stalled.length > 0;
      if (!late && chance(0.7)) await remove();
      if (!view(tab).remote) {
        log.push(`${where} sends it again`);
        void tab.doc.commit(view(tab).data);
      }
      if (late && chance(0.7)) {
        await tab.doc.idle();
        await remove();
      }
    } else if (roll < 32) {
      const base = tab.draft && chance(0.7) ? tab.draft : v.data;
      const file = chance(0.55) ? ++files : undefined;
      const next = change(base, !!file, file);
      log.push(
        `${where} ${file ? `imports ${file}` : "saves"}${base === v.data ? "" : " (older draft)"} [${nameOf(next)}]`,
      );
      save(tab, next, base, file);
      tab.draft = null;
    } else if (roll < 42) {
      tab.draft = v.data;
      log.push(`${where} opens a draft`);
    } else if (roll < 54) {
      const choice = chance(0.5) ? "local" : "remote";
      if (v.remote) log.push(`${where} answers ${choice}`);
      answer(tab, choice);
    } else if (roll < 62) {
      log.push(`${where} removes ${importOf(get(tab.owned.view).saved)}`);
      void tab.owned.remove();
    } else if (roll < 72) {
      log.push(`${where} undoes ${importOf(get(tab.owned.view).removed)}`);
      const before = v.account === null && tab.inventory.loadGuestMaterials();
      void tab.owned.undo();
      if (
        before &&
        importOf(tab.inventory.loadGuestMaterials()) !== importOf(before)
      )
        fail(`undo replaced import ${importOf(before)}`);
    } else if (roll < 77) {
      log.push(`${where} returns`);
      void tab.doc.refresh();
      void tab.owned.open(v.account);
    } else if (roll < 83) {
      net.mode = (["ok", "ok", "lost", "refused"] as const)[rng.int(4)]!;
      disk.full = chance(0.15);
      disk.tight = chance(0.3);
      log.push(
        `network ${net.mode}, storage ${disk.full ? "full" : disk.tight ? "tight" : "ok"}`,
      );
    } else if (roll < 88) {
      log.push(`${where} reloads`);
      tab.doc.dispose();
      tabs[index] = open(index, v.account);
    } else if (roll < 94) {
      const next = v.account === null ? (chance(0.7) ? "a" : "b") : null;
      log.push(`both sign ${next ? `in to ${next}` : "out"}`);
      signIn(next);
    } else {
      const file = ++files;
      const roster = change(rosters.get("a")?.roster ?? [], true, file);
      log.push(`other device imports ${file} [${nameOf(roster)}]`);
      storeAmounts("a", roster, { [MORA]: file }, store("a", roster));
    }
    if (stalled.length && chance(0.3)) {
      log.push("a stalled request saves its amounts");
      stalled.shift()!();
    }
    checkGuest();
    if (chance(0.5)) for (const t of tabs) await t.doc.idle();
    else await ticks();
    checkGuest();
  }

  // ── Everything works again: import, remove and undo, on every account ───
  net.mode = "ok";
  disk.full = disk.tight = false;
  for (const finish of stalled) finish();
  const settled = async () => {
    for (let i = 0; i < 100; i++) await Promise.resolve();
    for (const t of tabs) await t.doc.idle();
    deliver(0);
    deliver(1);
  };
  for (const account of [null, "a", "b"]) {
    log.push(`── final: ${account ?? "guest"}`);
    signIn(account);
    await settled();
    const tab = tabs[0]!;
    for (let i = 0; view(tab).remote && i < 5; i++) {
      answer(tab, "local");
      await settled();
    }
    do files++;
    while (files % 3 === 0);
    const file = files;
    const { data } = view(tab);
    save(tab, change(data, true, file), data, file);
    await settled();
    for (let i = 0; view(tab).remote && i < 5; i++) {
      answer(tab, "local");
      await settled();
    }
    const shows = async (saved: number | null, removed: number | null) => {
      await tab.owned.open(account);
      const now = get(tab.owned.view);
      assert.deepEqual(
        [importOf(now.saved), importOf(now.removed), now.error],
        [saved, removed, ""],
        `seed ${seed}\n    ${log.join("\n    ")}`,
      );
    };
    await shows(file, null);
    const before = get(tab.owned.view).saved;
    // A load that started first must not bring them back.
    void tab.owned.open(account);
    await tab.owned.remove();
    await settled();
    assert.equal(get(tab.owned.view).saved, null, `seed ${seed}`);
    await shows(null, file);
    await tab.owned.undo();
    await shows(file, null);
    assert.deepEqual(get(tab.owned.view).saved, before);
    checkGuest();
  }
  for (const [index, tab] of tabs.entries()) {
    tab.doc.dispose();
    tab.inventory.setInventoryAccount("a", storageOf(index));
  }
}

describe("owned amounts through imports, conflicts, sign-outs and Undo", () => {
  const only = process.env.FUZZ_SEED;
  const seeds = only
    ? [Number(only)]
    : Array.from({ length: RUNS }, (_, i) => i + 1);
  it(`never saves a refused import's amounts (${seeds.length} runs)`, async (t) => {
    // Failed requests are part of the test.
    t.mock.method(console, "error", () => {});
    const failed: number[] = [];
    for (const seed of seeds) {
      if (!process.env.FUZZ_COUNT) await run(seed);
      else await run(seed).catch(() => failed.push(seed));
    }
    if (process.env.FUZZ_COUNT)
      console.log(
        `failing seeds: ${failed.length}/${seeds.length} [${failed.slice(0, 10)}]`,
      );
    if (process.env.FUZZ_REACHED) console.log(reached);
    if (seeds.length >= 100)
      for (const [what, times] of Object.entries(reached))
        assert.ok(times >= 5, `${what} was reached only ${times} times`);
  });
});
