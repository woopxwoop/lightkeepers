/**
 * Rules, for the ignored list on the real engine:
 *
 * - every device's last change to a character reaches the account, whatever
 *   else changed meanwhile and however often saving failed;
 * - one account's list never reaches another, or a signed-out browser;
 * - signing out leaves none of the account's list in the browser;
 * - a change that isn't saved always shows as a problem or is still being
 *   sent, and only goes when the player agreed to sign out without it;
 * - saving the roster never changes the list.
 *
 * Each device changes its own characters, so "the last change" has one
 * answer. A guest's list joins the account they sign in to.
 *
 * Known gap, in the engine and so in every synced document: only the tab that
 * sent a save knows about it before the reply, so undoing that change in
 * another tab meanwhile, or, when the reply is lost, after another device has saved on top, can bring it back.
 * So requests finish before the player changes tab, and runs that lose
 * replies use one device with one tab.
 *
 * Replay with `FUZZ_SEED=<seed> pnpm exec tsx --test <this file>`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { get } from "svelte/store";
import {
  ignoredDocSpec,
  parseIgnored,
  withIgnored,
} from "../sync/ignored-doc.ts";
import { rosterDocSpec } from "../sync/roster-doc.ts";
import { memorySlotStorage, type SlotStorage } from "../sync/storage.ts";
import { createSyncedDoc } from "../sync/synced-doc.ts";
import { fakeServer } from "../sync/synced-doc.fixtures.ts";
import type { SyncTransport } from "../sync/transport.ts";
import { prng } from "#lib/testing/prng.js";
import { flushUnsent, sendUnsent } from "./ignored-sync.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 400);
const STEPS = 60;
const ACCOUNTS = ["a", "b"] as const;
const PREFIX = "lk:audit-ignored:";

/** One browser: its tabs share a storage, whose events arrive late. */
function browser(
  name: string,
  rows: ReturnType<typeof fakeServer>["server"],
  rng: ReturnType<typeof prng>,
  tabCount: number,
) {
  const shared = memorySlotStorage();
  const listeners: ((key: string, value: unknown) => void)[] = [];
  const late: (() => void)[] = [];
  const net = { down: false, loseReplies: false };
  const state = { session: null as string | null };
  const wait = async () => {
    for (let i = rng.int(5); i > 0; i--) await Promise.resolve();
  };
  const transport: SyncTransport = {
    async read() {
      const session = state.session;
      await wait();
      if (net.down || !session) return { status: "error", message: "no" };
      const row = rows.rows.get(session);
      const wire = row ? [...row.items] : null;
      await wait();
      return { status: "ok", wire, rev: row?.rev ?? null, account: session };
    },
    async write(wire, baseRev, account) {
      await wait();
      if (net.down || account !== state.session) {
        return { status: "error", message: "no" };
      }
      const row = rows.rows.get(account);
      if ((row?.rev ?? null) !== baseRev) {
        return {
          status: "conflict",
          wire: row ? [...row.items] : null,
          rev: row?.rev ?? null,
        };
      }
      rows.put(account, parseIgnored(wire));
      const rev = rows.rows.get(account)!.rev;
      await wait();
      if (net.loseReplies) return { status: "error", message: "timeout" };
      return { status: "written", rev };
    },
  };
  const tabStorage = (index: number): SlotStorage => ({
    ...shared,
    write(key, value) {
      shared.write(key, value);
      const copy: unknown = JSON.parse(JSON.stringify(value));
      late.push(() => listeners[1 - index]?.(key, copy));
      return true;
    },
    remove(key) {
      if (!shared.entries.has(key)) return;
      shared.remove(key);
      late.push(() => listeners[1 - index]?.(key, null));
    },
    watch(onChange) {
      listeners[index] = onChange;
      return () => {};
    },
  });
  const tabs = Array.from({ length: tabCount }, (_, i) => {
    const sync = createSyncedDoc(ignoredDocSpec, {
      storage: tabStorage(i),
      transport,
    });
    sendUnsent(sync);
    sync.setAccount(null);
    return sync;
  });
  const roster = createSyncedDoc(rosterDocSpec, {
    storage: { ...shared, watch: () => () => {} },
    transport,
  });
  roster.setAccount(null);
  return {
    name,
    net,
    state,
    tabs,
    /** The tab the player is in. */
    used: tabs[0],
    roster,
    shared,
    deliver: () => {
      for (const event of late.splice(0)) event();
    },
    idle: async () => {
      for (let i = 0; i < 3; i++) for (const tab of tabs) await tab.idle();
    },
  };
}

async function run(seed: number): Promise<void> {
  const rng = prng(seed);
  const log: string[] = [];
  const fail = (message: string): never =>
    assert.fail(`seed ${seed}: ${message}\n    ${log.join("\n    ")}`);
  const { server } = fakeServer();
  /** See "Known gap". */
  const losesReplies = rng.int(4) === 0;
  const tabCount = losesReplies ? 1 : 2;
  const names = losesReplies ? ["pc"] : ["pc", "phone"];
  const devices = names.map((name) => browser(name, server, rng, tabCount));
  /** Account → character → ignored, as the players last left it. */
  const expected = new Map(
    ACCOUNTS.map((id) => [id as string, new Map<string, boolean>()]),
  );
  /** Left unsaved by a player who was told: may or may not have arrived. */
  const either = new Set<string>();
  /** Device → the guest's changes, waiting for a sign-in. */
  const guests = new Map(devices.map((d) => [d.name, new Set<string>()]));

  const storedAccounts = (d: (typeof devices)[number]) =>
    d.shared.keys!(PREFIX)
      .map((key) => key.slice(PREFIX.length))
      .filter((id) => id !== "guest");

  async function settle(d: (typeof devices)[number]) {
    await d.idle();
    d.deliver();
    await d.idle();
  }

  for (let step = 0; step < STEPS; step++) {
    const d = devices[rng.int(devices.length)];
    const tab = d.tabs[rng.int(tabCount)];
    const { account } = get(tab.view);
    const roll = rng.int(100);
    if (roll < 45) {
      if (d.used !== tab || rng.int(2)) await settle(d);
      d.used = tab;
      d.deliver();
      const now = get(tab.view);
      // Tokens name who they belong to, so a leak shows.
      const id = `${now.account ?? `guest-${d.name}`}:${d.name}:${rng.int(3)}`;
      const on = !now.data.includes(id);
      log.push(`${d.name} ${now.account} ${on ? "ignore" : "stop"} ${id}`);
      void tab.commit(withIgnored(now.data, id, on));
      either.delete(`${now.account} ${id}`);
      if (now.account) expected.get(now.account)!.set(id, on);
      else if (on) guests.get(d.name)!.add(id);
      else guests.get(d.name)!.delete(id);
    } else if (roll < 55) {
      d.net.down = !d.net.down;
      log.push(`${d.name} down=${d.net.down}`);
    } else if (roll < 60) {
      if (!losesReplies) continue;
      d.net.loseReplies = !d.net.loseReplies;
      log.push(`${d.name} loseReplies=${d.net.loseReplies}`);
    } else if (roll < 68) {
      log.push(`${d.name} refresh`);
      void tab.refresh();
    } else if (roll < 74) {
      log.push(`${d.name} saves the roster`);
      // An earlier change still being sent would finish meanwhile.
      await settle(d);
      const before = JSON.stringify(
        d.shared.keys!(PREFIX).map((key) => d.shared.entries.get(key)),
      );
      await d.roster.commit([
        { name_id: `x${step}`, isOwned: true, progress: null },
      ]);
      const after = JSON.stringify(
        d.shared.keys!(PREFIX).map((key) => d.shared.entries.get(key)),
      );
      if (before !== after) fail("a roster save changed the list");
    } else if (account === null) {
      if (d.net.down) continue;
      const id = ACCOUNTS[rng.int(2)];
      await settle(d);
      log.push(`${d.name} signs in as ${id}`);
      d.state.session = id;
      for (const t of d.tabs) {
        t.setAccount(id);
        void t.forgetOthers();
      }
      // An older unsent change of this account goes first, then the guest's.
      for (let i = 0; i < 3; i++) {
        await settle(d);
        if (get(tab.view).status === "offline") break;
        await tab.refresh();
      }
      if (d.shared.entries.get(`${PREFIX}guest`)?.includes("guest-")) continue;
      for (const token of guests.get(d.name)!) {
        expected.get(id)!.set(token, true);
      }
      guests.get(d.name)!.clear();
    } else if (roll < 90) {
      log.push(`${d.name} signs out of ${account}`);
      // Storage events take milliseconds; no one clicks in another tab sooner.
      d.deliver();
      const saved = await flushUnsent(tab);
      if (!saved && rng.int(2)) {
        log.push("  stays: not saved");
        continue;
      }
      if (!saved) log.push("  anyway");
      d.state.session = null;
      await tab.discard(account);
      for (const t of d.tabs) {
        t.setAccount(null);
        void t.forgetOthers();
      }
      await settle(d);
      if (!saved) {
        for (const key of [...expected.get(account)!.keys()]) {
          if (key.includes(`:${d.name}:`) || key.startsWith("guest-")) {
            either.add(`${account} ${key}`);
          }
        }
      }
      if (storedAccounts(d).includes(account)) {
        fail(`${account}'s list is still on ${d.name}`);
      }
    } else {
      // The session ends by itself. Unsent changes may stay for next time.
      await settle(d);
      log.push(`${d.name} session of ${account} expires`);
      const unsent = get(tab.view).dirty;
      d.state.session = null;
      for (const t of d.tabs) {
        t.setAccount(null);
        void t.forgetOthers();
      }
      await settle(d);
      if (!unsent && storedAccounts(d).includes(account)) {
        fail(`${account}'s saved list stayed on ${d.name}`);
      }
    }

    if (rng.int(3) === 0) await settle(d);
    for (const device of devices) {
      for (const t of device.tabs) {
        const view = get(t.view);
        for (const id of view.data) {
          const [owner] = id.split(":");
          if (owner.startsWith("guest-")) continue;
          if (owner !== view.account) {
            fail(`${device.name} shows ${id} to ${view.account}`);
          }
        }
      }
    }
    // Nothing running: an unsent change must be visible as a problem.
    if (rng.int(4) === 0) {
      await settle(d);
      for (const t of d.tabs) await t.refresh();
      await settle(d);
      for (const t of d.tabs) {
        const view = get(t.view);
        if (view.account && view.dirty && view.error === null) {
          fail(`${d.name} has an unsaved change and says nothing`);
        }
      }
    }
  }

  log.push("── every device comes back online and signs in to both accounts");
  for (let round = 0; round < 3; round++) {
    for (const d of devices) {
      d.net.down = false;
      d.net.loseReplies = false;
      const mine = get(d.tabs[0].view).account ?? "a";
      for (const id of [mine, ...ACCOUNTS.filter((x) => x !== mine)]) {
        const guest = guests.get(d.name)!;
        d.state.session = id;
        for (const t of d.tabs) t.setAccount(id);
        for (let i = 0; i < 3; i++) {
          await settle(d);
          for (const t of d.tabs) await t.refresh();
          await settle(d);
        }
        for (const token of guest) expected.get(id)!.set(token, true);
        guest.clear();
      }
    }
  }
  for (const id of ACCOUNTS) {
    const sure = (key: string) => !either.has(`${id} ${key}`);
    const row = (server.rows.get(id)?.items ?? []).filter(sure);
    const want = [...expected.get(id)!]
      .filter(([key, on]) => on && sure(key))
      .map(([key]) => key)
      .sort();
    assert.deepEqual(
      row,
      want,
      `seed ${seed}: account ${id}\n    ${log.join("\n    ")}`,
    );
  }
}

const only = process.env.FUZZ_SEED;
it("keeps every change, and every list with its own account", async () => {
  if (only) return run(Number(only));
  for (let seed = 1; seed <= RUNS; seed++) await run(seed);
});
