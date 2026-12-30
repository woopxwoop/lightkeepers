/**
 * Randomized roster edits on the real roster spec, server rules and imports.
 *
 * The other fuzz tests use a list spec or goals, which merge. A roster never
 * merges: two different copies ask the player. Actors on one account:
 *
 * - two tabs of one browser (shared storage), which edit
 *   characters from the view or an older page draft, import GOOD files with
 *   gear, answer questions, reload, sign out and edit as a guest;
 * - another device editing the server copy;
 * - companion uploads through the real `saveCapture`.
 *
 * The network refuses requests or loses replies after the server stored them.
 * Requests overlap: a step often starts before the last one's have finished.
 * Writes go through the real `accountDocTable` on a fake database. Storage
 * events arrive before the player's next action, since they take milliseconds
 * (`synced-doc.fuzz.test.ts` covers late ones).
 *
 * Every edit gives one character a value never used before. Rules:
 *
 * - a value stays until someone who saw it replaced it, or the player chose
 *   the other side of a question (Save during a question chooses too);
 * - gear from an import the player turned down never reaches the server;
 * - an import replaces the server's gear once. Sent again, it leaves newer gear
 *   alone, unless the player chose it over the server's copy since.
 *
 * In every other run browser storage sometimes refuses writes. Then a reload
 * loses edits and an answer may not reach the other tab, so only the last rule
 * is checked.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/sync/roster.fuzz.test.ts`.
 * `FUZZ_COUNT=1 FUZZ_RUNS=1000 ...` runs every seed and prints how many fail.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import type { Character } from "../definitions.ts";
import {
  applyGoodRoster,
  type GoodCharacterRecord,
} from "../roster/good-import.ts";
import { writeImportOnce } from "../server/import-once.ts";
import { accountDocTable, type AccountDocDb } from "../server/account-doc.ts";
import {
  saveCapture,
  type Capture,
  type CaptureTable,
} from "../server/capture-upload.ts";
import { requireRosterEntries } from "../server/validation/roster.ts";
import { prng } from "../testing/prng.ts";
import {
  parseRosterDoc,
  rosterDocOf,
  rosterDocSpec,
  rosterOwnedFrom,
  type RosterDoc,
} from "./roster-doc.ts";
import type { SlotStorage } from "./storage.ts";
import { createSyncedDoc, type SyncedDoc } from "./synced-doc.ts";
import type { SyncTransport } from "./transport.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 300);
const STEPS = 60;
const NAMES = ["Albedo", "Bennett", "Chongyun", "Diluc"];
const catalog = NAMES.map((name) => ({
  name,
  name_id: name,
  released_at: "2020-09-28",
})) as unknown as Character[];

/** A progress value no other edit uses: `n` spelled in level and talents. */
function progressOf(n: number) {
  return {
    level: 1 + (n % 90),
    ascension: 0,
    constellation: 0,
    talents: { normal: 1 + (Math.floor(n / 90) % 10), skill: 1, burst: 1 },
    weapon: null,
  };
}
const valueOf = (entry: RosterDoc[number]) =>
  `${entry.name_id}=${entry.progress ? `${entry.progress.level}/${entry.progress.talents.normal}` : "-"}`;
const valuesIn = (doc: RosterDoc) =>
  new Set(doc.filter((entry) => entry.progress).map(valueOf));

type Row = Record<string, unknown> & { updated_at: string };

/** The PostgREST calls `accountDocTable` makes, on one row. */
function fakeDb() {
  const state = { row: null as Row | null };
  const error = null;
  const db = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: structuredClone(state.row),
            error,
          }),
        }),
      }),
      insert: (row: Row) => ({
        select: async () => {
          if (state.row) return { data: null, error: { code: "23505" } };
          state.row = structuredClone(row);
          return { data: [{ updated_at: row.updated_at }], error };
        },
      }),
      update: (row: Row) => ({
        eq: () => ({
          eq: (_column: string, rev: string) => ({
            select: async () => {
              if (state.row?.updated_at !== rev) return { data: [], error };
              state.row = { ...state.row, ...structuredClone(row) };
              return { data: [{ updated_at: row.updated_at }], error };
            },
          }),
        }),
      }),
    }),
  } as unknown as AccountDocDb;
  return { state, db };
}

const gearId = (columns: Record<string, unknown>) =>
  (columns.weapons as { id: number }[] | undefined)?.[0]?.id ?? null;

/** One browser's storage. Writes queue an event for the other tab. */
function sharedStorage() {
  const entries = new Map<string, string>();
  const listeners = [0, 1].map(
    () => new Set<(key: string, value: unknown) => void>(),
  );
  const pending: { tab: number; key: string; json: string | null }[] = [];
  const disk = { full: false };
  const parse = (json: string | null | undefined): unknown =>
    json == null ? null : JSON.parse(json);
  const tab = (index: number): SlotStorage => ({
    read: (key) => parse(entries.get(key)),
    write(key, value) {
      const json = JSON.stringify(value);
      if (disk.full) return false;
      if (entries.get(key) === json) return true;
      entries.set(key, json);
      pending.push({ tab: 1 - index, key, json });
      return true;
    },
    remove(key) {
      entries.delete(key);
      pending.push({ tab: 1 - index, key, json: null });
    },
    watch(onChange) {
      listeners[index].add(onChange);
      return () => listeners[index].delete(onChange);
    },
  });
  const deliver = (index: number) => {
    for (;;) {
      const at = pending.findIndex((event) => event.tab === index);
      if (at < 0) return;
      const [event] = pending.splice(at, 1);
      for (const listener of listeners[index])
        listener(event.key, parse(event.json));
    }
  };
  /** The import gear account `a` still has to send, by id. */
  const waitingGear = () => {
    const slot = parse(entries.get("lk:roster:a")) as {
      attach?: Record<string, unknown>;
    } | null;
    return slot?.attach ? gearId(slot.attach) : null;
  };
  return { tab, deliver, waitingGear, disk };
}

type Tab = {
  doc: SyncedDoc<RosterDoc>;
  draft: RosterDoc | null;
  /** The page is gone. The server may still get its requests. */
  close(): void;
};

/** What the runs reached, so a rule can't pass by never being tested. */
const reached = { imports: 0, repeats: 0 };

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const chance = (p: number) => rng.next() < p;
  const pick = <T>(items: readonly T[]): T => items[rng.int(items.length)];
  const log: string[] = [];
  const fail = (message: string): never =>
    assert.fail(`seed ${seed}: ${message}\n    ${log.join("\n    ")}`);

  const { state, db } = fakeDb();
  let clock = Date.parse("2026-01-01T00:00:00Z");
  const table = accountDocTable(db, "user_rosters", () => ++clock);
  const net = { mode: "ok" as "ok" | "lost" | "refused", failReads: false };
  /** Gear ids of imports the player turned down. */
  const declined = new Set<number>();
  let declinedSent: number | null = null;
  /** Gear ids the server took, by the import's own id. */
  const taken = new Set<number>();
  let replacedTwice: number | null = null;
  /** Tabs whose next accepted import is one the player chose. */
  const chosen = new Set<number>();
  const seenIds = new Set<unknown>();
  const fullDisk = seed % 2 === 0;

  const error = { status: "error", message: "network" } as const;
  /** The tab whose request is starting. */
  let sender = 0;
  const transport: SyncTransport = {
    async read() {
      if (net.failReads) return error;
      const { data, rev } = await table.read("a", "roster");
      return { status: "ok", wire: data, rev, account: "a" };
    },
    async write(wire, baseRev, _account, attach) {
      const by = sender;
      if (net.mode === "refused") return error;
      const gear = attach ? gearId(attach) : null;
      const { attachId, ...columns } = attach ?? {};
      const roster = requireRosterEntries(wire);
      const before = state.row && gearId(state.row);
      const result =
        gear === null
          ? await table.write("a", { roster }, baseRev)
          : await writeImportOnce(
              table,
              {
                userId: "a",
                id: attachId as string,
                baseRev,
                columns: { roster },
                gear: columns,
                now: () => clock,
              },
              (row) => table.write("a", row, baseRev),
            );
      if (gear !== null && result.status === "written") {
        reached.imports++;
        // Choosing an import gives it a new id. A replay has one seen before.
        if (!seenIds.has(attachId) && chosen.delete(by)) taken.delete(gear);
        seenIds.add(attachId);
        if (taken.has(gear)) reached.repeats++;
        // Something newer was there, and the player didn't ask for this.
        if (taken.has(gear) && before !== gear && gearId(state.row!) === gear)
          replacedTwice = gear;
        taken.add(gear);
      }
      if (result.status === "written" && gear !== null && declined.has(gear))
        declinedSent = gear;
      if (net.mode === "lost" || result.status === "error") return error;
      if (result.status === "written") return result;
      const { data, rev } = await table.read("a", "roster");
      return { status: "conflict", wire: data, rev };
    },
  };

  const storage = sharedStorage();
  const open = (index: number): Tab => {
    let closed = false;
    /** No code runs in a closed page, so a late reply is never handled. */
    const reply = <T>(result: T): T | Promise<T> =>
      closed ? new Promise<T>(() => {}) : result;
    const doc = createSyncedDoc(rosterDocSpec, {
      storage: storage.tab(index),
      transport: {
        read: async () => reply(await transport.read()),
        write: async (...args) => {
          sender = index;
          return reply(await transport.write(...args));
        },
      },
      trace: process.env.FUZZ_TRACE
        ? (e) => log.push(`  . tab${index} ${e.step}: ${e.detail}`)
        : undefined,
    });
    return {
      doc,
      draft: null,
      close() {
        closed = true;
        doc.dispose();
      },
    };
  };
  const tabs = [open(0), open(1)];
  const view = (tab: Tab) => get(tab.doc.view);
  /** The player chose this browser's copy, so its import counts as new. */
  const choose = (index: number) => {
    const gear = storage.waitingGear();
    // With storage full, a tab may hold an import that isn't stored.
    if (fullDisk) chosen.add(index);
    else if (gear !== null) taken.delete(gear);
  };

  let n = 0;
  /** Values nobody has replaced or turned down. */
  const live = new Set<string>();
  const retire = (dropped: Iterable<string>, kept: Set<string>) => {
    for (const value of dropped) if (!kept.has(value)) live.delete(value);
  };
  /** A document replaced by someone who had seen it. */
  const replaced = (before: RosterDoc, after: RosterDoc) => {
    for (const value of valuesIn(after))
      if (!valuesIn(before).has(value)) live.add(value);
    retire(valuesIn(before), valuesIn(after));
  };
  /** The base with one character changed, as a page's edit saves it. */
  const edited = (base: RosterDoc) => {
    const id = pick(NAMES);
    const owned = rosterOwnedFrom(catalog, base).map((c) =>
      c.name_id === id ? { ...c, isOwned: true, progress: progressOf(++n) } : c,
    );
    return rosterDocOf(owned, base);
  };
  const capture = (share = 0.7): Capture => {
    const characters = new Map<string, GoodCharacterRecord>();
    for (const name of NAMES)
      if (chance(share))
        characters.set(name, { key: name, ...progressOf(++n) });
    return {
      characters,
      weapons: [{ id: ++n }] as unknown as Capture["weapons"],
      artifacts: [],
      achievements: null,
    };
  };

  /** The table as another device and the companion write to it. */
  const elsewhere: CaptureTable = {
    read: table.read,
    async write(userId, columns, baseRev) {
      const { data, rev } = await table.read(userId, "roster");
      const result = await table.write(userId, columns, baseRev);
      // A write that lost a race changed nothing.
      if (result.status === "written" && rev === baseRev) {
        const next = columns.roster as RosterDoc;
        log.push(`  stored [${[...valuesIn(next)]}]`);
        replaced(parseRosterDoc(data), next);
      }
      return result;
    },
  };

  const importFile = (tab: Tab, file: Capture) => {
    const base = view(tab).data;
    const next = rosterDocOf(
      applyGoodRoster(rosterOwnedFrom(catalog, base), file.characters),
      base,
    );
    replaced(base, next);
    const { weapons, artifacts } = file;
    return tab.doc.commit(next, { attach: { weapons, artifacts } });
  };

  for (const tab of tabs) tab.doc.setAccount("a");
  for (const tab of tabs) await tab.doc.idle();

  for (let step = 0; step < STEPS; step++) {
    storage.deliver(0);
    storage.deliver(1);
    const index = rng.int(2);
    const tab = tabs[index];
    const v = view(tab);
    const where = `tab${index}(${v.account ?? "guest"})`;
    const roll = rng.int(100);

    if (roll < 4 && v.account === "a" && !v.dirty && !v.remote) {
      // The start of a repeat, which chance alone rarely reaches.
      net.mode = "lost";
      net.failReads = false;
      const file = capture(chance(0.5) ? 0 : 0.7);
      log.push(`${where} import #${gearId(file)}, and the reply is lost`);
      await importFile(tab, file);
      net.mode = "ok";
      if (chance(0.7)) {
        const upload = { userId: "a", catalog, capture: capture(0) };
        log.push(`companion uploads gear #${gearId(upload.capture)}`);
        await saveCapture(elsewhere, upload);
      }
      storage.deliver(1 - index);
      const again = pick(tabs);
      if (!view(again).remote) {
        log.push(`tab${tabs.indexOf(again)} sends it again`);
        void again.doc.commit(view(again).data);
      }
    } else if (roll < 35) {
      const useDraft = tab.draft !== null && chance(0.6);
      const base = useDraft ? tab.draft! : v.data;
      const importing = !useDraft && chance(0.3);
      const file = importing ? capture() : null;
      const next = file
        ? rosterDocOf(
            applyGoodRoster(rosterOwnedFrom(catalog, base), file.characters),
            base,
          )
        : edited(base);
      log.push(
        `${where} ${file ? `import #${gearId(file)}` : "save"}${useDraft ? " (draft)" : ""} [${[...valuesIn(next)]}]`,
      );
      replaced(base, next);
      // Save during a question answers it: this copy wins.
      if (v.remote) retire(valuesIn(v.remote), valuesIn(next));
      if (v.remoteSource === "server") choose(index);
      void tab.doc.commit(next, {
        ...(useDraft ? { basedOn: base } : {}),
        ...(file && v.account !== null
          ? { attach: { weapons: file.weapons, artifacts: file.artifacts } }
          : {}),
      });
      tab.draft = null;
    } else if (roll < 41) {
      tab.draft = v.data;
      log.push(`${where} opens a draft`);
    } else if (roll < 47) {
      log.push(`${where} refresh`);
      void tab.doc.refresh();
    } else if (roll < 60) {
      for (let ticks = rng.int(12); ticks > 0; ticks--) await Promise.resolve();
      log.push("some time passes");
    } else if (roll < 74) {
      if (v.status !== "ask" || !v.remote) continue;
      const choice = pick(["local", "remote"] as const);
      const [kept, dropped] =
        choice === "local" ? [v.data, v.remote] : [v.remote, v.data];
      log.push(`${where} answers ${choice}`);
      retire(valuesIn(dropped), valuesIn(kept));
      // The other copy came from the server: a waiting import is turned down.
      // (With a saved copy from this browser the gear may belong to either.)
      const gear = storage.waitingGear();
      if (choice === "remote" && v.remoteSource === "server" && gear !== null)
        declined.add(gear);
      if (choice === "local" && v.remoteSource === "server") choose(index);
      void tab.doc.resolve(choice, v.remote);
    } else if (roll < 80) {
      net.mode = pick(["ok", "ok", "lost", "refused"] as const);
      net.failReads = chance(0.2);
      storage.disk.full = fullDisk && chance(0.4);
      log.push(
        `network ${net.mode}${net.failReads ? ", reads fail" : ""}${storage.disk.full ? ", storage full" : ""}`,
      );
    } else if (roll < 84) {
      log.push(`${where} reloads`);
      tab.close();
      storage.deliver(index);
      tabs[index] = open(index);
      tabs[index].doc.setAccount(v.account);
    } else if (roll < 89) {
      const next = v.account === null ? "a" : null;
      log.push(`both sign ${next === null ? "out" : "in"}`);
      for (const t of tabs) {
        t.doc.setAccount(next);
        t.draft = null;
      }
    } else if (roll < 95) {
      const { data, rev } = await table.read("a", "roster");
      const next = edited(parseRosterDoc(data));
      log.push(`device saves [${[...valuesIn(next)]}]`);
      await elsewhere.write("a", { roster: next }, rev);
    } else {
      // Often only the gear is new.
      const upload = {
        userId: "a",
        catalog,
        capture: capture(chance(0.6) ? 0 : 0.7),
      };
      log.push(`companion uploads #${gearId(upload.capture)}`);
      await saveCapture(elsewhere, upload);
    }
    if (chance(0.5)) for (const t of tabs) await t.doc.idle();
    if (declinedSent !== null && !fullDisk)
      fail(`gear of declined import #${declinedSent} reached the server`);
    if (replacedTwice !== null)
      fail(`import #${replacedTwice} replaced newer gear when sent again`);
  }

  // ── Final round: healthy network, this browser keeps its own copy ─────
  log.push("── final");
  for (const tab of tabs) await tab.doc.idle();
  net.mode = "ok";
  net.failReads = false;
  storage.disk.full = false;
  // A guest copy with an open question is offered only once it is answered.
  for (const index of [0, 1]) {
    storage.deliver(index);
    tabs[index].doc.setAccount(null);
    const v = view(tabs[index]);
    if (!v.remote) continue;
    retire(valuesIn(v.remote), valuesIn(v.data));
    await tabs[index].doc.resolve("local", v.remote);
  }
  for (const index of [0, 1, 0, 1]) {
    storage.deliver(index);
    const tab = tabs[index];
    tab.doc.setAccount("a");
    await tab.doc.refresh();
    for (let round = 0; round < 4; round++) {
      const v = view(tab);
      if (v.status === "ask" && v.remote) {
        log.push(`tab${index} answers local`);
        retire(valuesIn(v.remote), valuesIn(v.data));
        if (v.remoteSource === "server") choose(index);
        await tab.doc.resolve("local", v.remote);
      } else await tab.doc.commit(v.data);
      await tab.doc.idle();
    }
  }
  if (replacedTwice !== null)
    fail(`import #${replacedTwice} replaced newer gear when sent again`);
  // A new import still replaces everything.
  const file = capture();
  await importFile(tabs[0], file);
  if (gearId(state.row!) !== gearId(file))
    fail("the last import lost its gear");
  const stored = valuesIn(parseRosterDoc(state.row?.roster));
  for (const value of fullDisk ? [] : live)
    if (!stored.has(value))
      fail(`lost ${value}; the server has [${[...stored]}]`);
  for (const tab of tabs) tab.close();
}

describe("the roster across tabs, devices, imports and lost replies", () => {
  const only = process.env.FUZZ_SEED;
  const seeds = only
    ? [Number(only)]
    : Array.from({ length: RUNS }, (_, i) => i + 1);
  it(`never drops a change without asking (${seeds.length} runs)`, async () => {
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
    if (seeds.length >= 100) assert.ok(reached.repeats >= 50, "no repeats");
  });
});
