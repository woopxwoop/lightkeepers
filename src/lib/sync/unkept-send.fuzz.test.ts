/**
 * Rule: while players only add, nothing the account holds ever disappears
 * from it.
 *
 * Two tabs of one account share a storage that sometimes refuses writes, on a
 * network that refuses requests or loses replies. A tab may then have sent a
 * copy the other tab never had, and must not treat what the other tab lacks
 * as removed. Signing out removes the stored copy, also while a save is on its
 * way; the other tab hears of it later, and an empty copy isn't a removal.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/sync/unkept-send.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { get } from "svelte/store";
import { prng } from "#lib/testing/prng.js";
import { createSyncedDoc } from "./synced-doc.ts";
import { memorySlotStorage } from "./storage.ts";
import { doc, fakeServer, makeSpec } from "./synced-doc.fixtures.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 2000);
const STEPS = 30;

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const log: string[] = [];
  const shared = memorySlotStorage();
  const { server, transport } = fakeServer();
  server.session = "a";
  const listeners: ((key: string, value: unknown) => void)[] = [];
  /** Storage events the other tab has not seen yet. */
  const late: (() => void)[] = [];
  const refuses = [false, false];
  let loseReplies = false;
  /** Replies held back until something waits for them. */
  const replies: ((value: unknown) => void)[] = [];
  const settle = async () => {
    let idle = false;
    void Promise.all(tabs.map((tab) => tab.idle())).then(() => (idle = true));
    while (!idle) {
      for (const reply of replies.splice(0)) reply(null);
      await Promise.resolve();
    }
  };
  const tabs = [0, 1].map((i) =>
    createSyncedDoc(makeSpec(), {
      storage: {
        read: shared.read,
        write(key, value) {
          if (refuses[i]) return false;
          shared.write(key, value);
          const copy: unknown = JSON.parse(JSON.stringify(value));
          late.push(() => listeners[1 - i](key, copy));
          return true;
        },
        remove(key) {
          if (!shared.entries.has(key)) return;
          shared.remove(key);
          late.push(() => listeners[1 - i](key, null));
        },
        keys: shared.keys,
        watch(onChange) {
          listeners[i] = onChange;
          return () => {};
        },
      },
      transport: {
        ...transport,
        async write(...args) {
          const res = await transport.write(...args);
          // Often still on its way when the next steps happen.
          const lost = loseReplies;
          if (rng.int(2) > 0) await new Promise((done) => replies.push(done));
          return lost ? { status: "error", message: "timeout" } : res;
        },
      },
    }),
  );
  for (const tab of tabs) tab.setAccount("a");
  const held = new Set<string>();
  for (let step = 0; step < STEPS; step++) {
    const i = rng.int(2);
    const roll = rng.int(100);
    if (roll < 8) {
      const { account } = get(tabs[i].view);
      if (account !== null && server.session !== null) {
        log.push(`tab${i} signs out`);
        server.session = null;
        void tabs[i].discard(account);
      } else {
        if (account === null) server.session = "a";
        log.push(`tab${i} hears of the session: ${server.session}`);
        tabs[i].setAccount(server.session);
        void tabs[i].forgetOthers();
      }
    } else if (roll < 35) {
      const { data } = get(tabs[i].view);
      log.push(`tab${i} adds t${step}`);
      void tabs[i].commit(doc(...data.items, `t${step}`), {
        basedOn: data,
      });
    } else if (roll < 50) {
      log.push(`tab${i} refreshes`);
      void tabs[i].refresh();
    } else if (roll < 65) {
      refuses[i] = !refuses[i];
      log.push(`tab${i} storage refuses=${refuses[i]}`);
    } else if (roll < 75) {
      loseReplies = !loseReplies;
      log.push(`loseReplies=${loseReplies}`);
    } else if (roll < 82) {
      server.failReads = !server.failReads;
      log.push(`failReads=${server.failReads}`);
    } else if (roll < 90) {
      server.failWrites = !server.failWrites;
      log.push(`failWrites=${server.failWrites}`);
    } else {
      log.push("storage events arrive");
      for (const event of late.splice(0)) event();
    }
    if (rng.int(2) > 0) await settle();
    else for (let n = rng.int(12); n > 0; n--) await Promise.resolve();
    const items = server.rows.get("a")?.items ?? [];
    for (const token of held) {
      assert.ok(
        items.includes(token),
        `seed ${seed}: the account lost ${token}\n    ${log.join("\n    ")}`,
      );
    }
    for (const token of items) held.add(token);
  }
  await settle();
  for (const tab of tabs) tab.dispose();
}

const only = process.env.FUZZ_SEED;
it("never removes what another tab didn't have", async () => {
  if (only) return run(Number(only));
  for (let seed = 1; seed <= RUNS; seed++) await run(seed);
});
