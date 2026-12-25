/**
 * Rule: guest data that storage kept is always in the guest slot, an account
 * slot or a server copy, as long as no one removes it.
 *
 * Two tabs share one storage that sometimes refuses writes, so an account can
 * take guest data without its slot being stored. Saves only add tokens, and
 * open questions are never answered, so no step may lose one.
 *
 * Replay a failure with
 * `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/sync/guest-owed.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { get } from "svelte/store";
import { prng } from "#lib/testing/prng.js";
import { createSyncedDoc } from "./synced-doc.ts";
import { memorySlotStorage, type SlotStorage } from "./storage.ts";
import { doc, fakeServer, makeSpec } from "./synced-doc.fixtures.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 2000);
const STEPS = 40;

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const log: string[] = [];
  const shared = memorySlotStorage();
  const { server, transport } = fakeServer();
  const spec = {
    ...makeSpec({ ask: rng.next() < 0.5 }),
    saveAnswersAsk: false,
  };
  const listeners: ((key: string, value: unknown) => void)[] = [];
  /** Storage events the other tab has not seen yet. */
  const late: (() => void)[] = [];
  const refuses = [false, false];
  const tabStorage = (index: number): SlotStorage => ({
    read: shared.read,
    write(key, value) {
      if (refuses[index]) return false;
      shared.write(key, value);
      const copy: unknown = JSON.parse(JSON.stringify(value));
      late.push(() => listeners[1 - index](key, copy));
      return true;
    },
    remove: shared.remove,
    watch(onChange) {
      listeners[index] = onChange;
      return () => {};
    },
  });
  const tabs = [0, 1].map((i) =>
    createSyncedDoc(spec, { storage: tabStorage(i), transport }),
  );
  for (const tab of tabs) tab.setAccount(null);
  const kept = new Set<string>();
  let n = 0;
  /** The guest copy an editor was opened on, before the last sign-in. */
  let older = doc();

  // Most runs start where the risk is: an account has taken guest data, and
  // storage refused its slot.
  if (rng.int(4) > 0) {
    log.push("tab0 save t1, then sign in to a full storage");
    await tabs[0].commit(doc(`t${++n}`));
    older = get(tabs[0].view).data;
    refuses[0] = true;
    server.failWrites = true;
    server.session = "a";
    tabs[0].setAccount("a");
    await tabs[0].idle();
    refuses[0] = false;
    server.failWrites = false;
    server.failReads = rng.int(2) === 0;
    kept.add("t1");
  }

  for (let step = 0; step < STEPS; step++) {
    const i = rng.int(2);
    const tab = tabs[i];
    // Known gap, not covered here: a save from a tab that has not seen another
    // tab's open question replaces that tab's draft.
    const slotKey = `lk:t:${get(tab.view).account ?? "guest"}`;
    if (shared.entries.get(slotKey)?.includes('"ask":')) {
      for (const event of late.splice(0)) event();
    }
    const view = get(tab.view);
    const roll = rng.int(100);
    if (roll < 30) {
      const token = `t${++n}`;
      const next = doc(...view.data.items, token);
      log.push(`tab${i} ${view.account} save ${token}`);
      await tab.commit(next, { basedOn: view.data });
    } else if (roll < 42 && view.account === null && !view.remote) {
      // A guest editor opened on an older copy, saving that copy again.
      log.push(`tab${i} guest saves older [${older.items}]`);
      if (older.items.length > 0) {
        await tab.commit(older, { basedOn: doc(...older.items, "older") });
      }
    } else if (roll < 50) {
      log.push(`tab${i} ${view.account} saves again`);
      await tab.commit(view.data, { basedOn: view.data });
    } else if (roll < 70) {
      server.session = view.account === null ? "a" : null;
      if (view.account === null) older = view.data;
      log.push(`tab${i} session ${server.session}`);
      tab.setAccount(server.session);
    } else if (roll < 82) {
      refuses[i] = !refuses[i];
      log.push(`tab${i} storage refuses=${refuses[i]}`);
    } else if (roll < 88) {
      server.failReads = !server.failReads;
      log.push(`failReads=${server.failReads}`);
    } else if (roll < 92) {
      server.failWrites = !server.failWrites;
      log.push(`failWrites=${server.failWrites}`);
    } else {
      log.push("storage events arrive");
      for (const event of late.splice(0)) event();
    }
    await Promise.all(tabs.map((t) => t.idle()));

    const guest = shared.entries.get("lk:t:guest") ?? "";
    const places =
      guest +
      (shared.entries.get("lk:t:a") ?? "") +
      JSON.stringify(server.rows.get("a")?.items ?? []);
    for (const token of kept) {
      assert.ok(
        places.includes(`"${token}"`),
        `seed ${seed}: lost ${token}\n    ${log.join("\n    ")}`,
      );
    }
    for (const [, token] of guest.matchAll(/"(t\d+)"/g)) kept.add(token);
  }
  for (const tab of tabs) tab.dispose();
}

const only = process.env.FUZZ_SEED;
it("never loses stored guest data when storage refuses writes", async () => {
  if (only) return run(Number(only));
  for (let seed = 1; seed <= RUNS; seed++) await run(seed);
});
