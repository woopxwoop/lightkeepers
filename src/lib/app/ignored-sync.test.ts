/** Signing out while a save is still on its way (ADR-0042). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import { ignoredDocSpec } from "../sync/ignored-doc.ts";
import { memorySlotStorage, type SlotStorage } from "../sync/storage.ts";
import { createSyncedDoc } from "../sync/synced-doc.ts";
import { fakeServer } from "../sync/synced-doc.fixtures.ts";
import { flushUnsent, sendUnsent } from "./ignored-sync.ts";

const KEY = "lk:audit-ignored:a";

function setup() {
  const { server, transport } = fakeServer();
  server.session = "a";
  const shared = memorySlotStorage();
  const listeners: ((key: string, value: unknown) => void)[] = [];
  const late: (() => void)[] = [];
  /** Storage events reach the other tabs a moment after the change. */
  const events = { held: false };
  const tell = (from: number, key: string, value: unknown) => {
    const deliver = () =>
      listeners.forEach((listen, i) => i !== from && listen(key, value));
    if (events.held) late.push(deliver);
    else deliver();
  };
  const tab = (index: number) => {
    const storage: SlotStorage = {
      ...shared,
      write(key, value) {
        shared.write(key, value);
        tell(index, key, JSON.parse(JSON.stringify(value)));
        return true;
      },
      remove(key) {
        shared.remove(key);
        tell(index, key, null);
      },
      watch(onChange) {
        listeners[index] = onChange;
        return () => {};
      },
    };
    const sync = createSyncedDoc(ignoredDocSpec, { storage, transport });
    sendUnsent(sync);
    sync.setAccount("a");
    return sync;
  };
  return { server, shared, tab, events };
}

describe("signing out", () => {
  for (const [name, items] of [
    ["the account's first save", null],
    ["a later save", ["Z"]],
  ] as const) {
    it(`leaves nothing behind when ${name} lands afterwards`, async () => {
      const { server, shared, tab } = setup();
      if (items) server.put("a", [...items]);
      const here = tab(0);
      await here.idle();
      const release = server.hold();
      void here.commit([...(items ?? []), "A"].sort());
      await Promise.resolve();
      const gone = here.discard("a");
      assert.equal(shared.entries.has(KEY), false);
      release();
      await gone;
      assert.equal(shared.entries.has(KEY), false);
      assert.deepEqual(get(here.view).data, []);
    });

    it(`keeps the account's list when another tab signs out during ${name}`, async () => {
      const { server, shared, tab } = setup();
      if (items) server.put("a", [...items]);
      const saved = [...(items ?? []), "A"].sort();
      const saving = tab(0);
      const other = tab(1);
      await saving.idle();
      await other.idle();
      const release = server.hold();
      void saving.commit(saved);
      await Promise.resolve();
      const gone = other.discard("a");
      release();
      await gone;
      await saving.idle();
      // The session reaches this tab last.
      saving.setAccount(null);
      await saving.forgetOthers();
      assert.equal(shared.entries.has(KEY), false);

      saving.setAccount("a");
      await saving.idle();
      await saving.idle();
      assert.deepEqual(server.rows.get("a")?.items, saved);
      assert.deepEqual(get(saving.view).data, saved);
    });
  }

  it("leaves nothing behind when another tab still has the change", async () => {
    const { server, shared, tab, events } = setup();
    server.put("a", ["Z"]);
    const here = tab(0);
    const other = tab(1);
    await here.idle();
    await other.idle();
    server.failWrites = true;
    await here.commit(["A", "Z"]);
    const release = server.hold();
    void other.refresh();
    await Promise.resolve();
    events.held = true;
    const gone = here.discard("a");
    release();
    await gone;
    await other.idle();
    other.setAccount(null);
    await other.forgetOthers();
    assert.equal(shared.entries.has(KEY), false);
  });

  it("says a change isn't saved when the server refuses it", async () => {
    const { server, tab } = setup();
    const here = tab(0);
    await here.idle();
    server.failWrites = true;
    await here.commit(["A"]);
    assert.equal(await flushUnsent(here), false);
    server.failWrites = false;
    assert.equal(await flushUnsent(here), true);
    assert.deepEqual(server.rows.get("a")?.items, ["A"]);
  });

  it("doesn't wait forever for a server that never answers", async () => {
    const { server, tab } = setup();
    const here = tab(0);
    await here.idle();
    const release = server.hold();
    void here.commit(["A"]);
    assert.equal(await flushUnsent(here, 10), false);
    release();
  });
});
