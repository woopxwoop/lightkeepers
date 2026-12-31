/**
 * Synced-document engine (docs/design/account-sync.md).
 *
 * The fake server applies the real route rules: `baseRev` compare-and-swap,
 * create-only on null, and refusing a write for an account that is not
 * signed in. `hold()` keeps requests in flight to test account switches.
 *
 * Run: pnpm exec tsx --test src/lib/sync/synced-doc.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { get } from "svelte/store";
import {
  createSyncedDoc,
  defineSyncedDocSpec,
  GUEST_STORAGE_ERROR,
} from "./synced-doc.ts";
import { memorySlotStorage } from "./storage.ts";
import {
  doc,
  fakeServer,
  makeSpec,
  unionMerge,
  type Doc,
} from "./synced-doc.fixtures.ts";

function setup(mode?: { ask: boolean }) {
  const storage = memorySlotStorage();
  const { server, transport } = fakeServer();
  const synced = createSyncedDoc(makeSpec(mode), { storage, transport });
  const signIn = (id: string | null) => {
    server.session = id;
    synced.setAccount(id);
  };
  return { storage, server, synced, signIn, view: () => get(synced.view) };
}

describe("guest", () => {
  it("stores on the device only", async () => {
    const { synced, signIn, server, storage, view } = setup();
    signIn(null);
    await synced.commit(doc("a"));
    assert.deepEqual(view().data.items, ["a"]);
    assert.equal(view().status, "local");
    assert.deepEqual(server.calls, []);
    assert.ok(storage.entries.has("lk:t:guest"));
  });

  it("refuses to commit before the session is known", () => {
    const { synced } = setup();
    assert.throws(() => synced.commit(doc("a")), /setAccount must run first/);
  });
});

describe("signed in", () => {
  it("is not ready until the session is known", async () => {
    const { synced, signIn, view } = setup();
    assert.equal(view().ready, false);
    signIn(null);
    assert.equal(view().ready, true);
    void synced;
  });

  it("takes the server copy when nothing is pending locally", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x", "y"]);
    signIn("a");
    assert.equal(view().status, "loading");
    await synced.idle();
    assert.deepEqual(view().data.items, ["x", "y"]);
    assert.equal(view().status, "synced");
  });

  it("creates the server copy when the account has none", async () => {
    const { synced, signIn, server, view } = setup();
    signIn("a");
    await synced.idle();
    await synced.commit(doc("a1"));
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["a1"]);
    assert.ok(server.calls.includes("write:a:null"));
    assert.equal(view().status, "synced");
  });

  it("sends edits against the last revision", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    await synced.commit(doc("x", "y"));
    await synced.idle();
    assert.ok(server.calls.includes("write:a:r1"));
    assert.deepEqual(server.rows.get("a")?.items, ["x", "y"]);
    assert.equal(view().status, "synced");
  });

  it("a stale draft merges onto newer data instead of replacing it", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const draftBase = view().data; // a page took its draft here
    await synced.commit(doc("x", "other-surface")); // another surface saved
    await synced.idle();
    await synced.commit(doc("x", "draft-edit"), { basedOn: draftBase });
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, [
      "x",
      "other-surface",
      "draft-edit",
    ]);
  });

  it("device-only changes do not send anything", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    await synced.commit({ items: ["x"], pick: "x" });
    await synced.idle();
    assert.equal(server.calls.filter((c) => c.startsWith("write")).length, 0);
  });

  it("merges after a conflict and sends the merge", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["x", "other-device"]); // r2
    await synced.commit(doc("x", "mine"));
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, [
      "x",
      "other-device",
      "mine",
    ]);
    assert.deepEqual(view().data.items, ["x", "other-device", "mine"]);
    assert.equal(view().status, "synced");
  });

  it("keeps a local removal through a conflict", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x", "y"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["x", "y", "z"]);
    await synced.commit(doc("x"));
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "z"]);
  });

  it("an edit made while saving is sent next", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "1"));
    await Promise.resolve();
    void synced.commit(doc("x", "1", "2"));
    release();
    await first;
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "1", "2"]);
    assert.equal(view().status, "synced");
  });

  it("saving back to the base while a write is in flight is still sent", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "1"));
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(view().status, "saving");
    void synced.commit(doc("x"));
    release();
    await first;
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x"]);
    assert.equal(view().status, "synced");
  });
});

describe("failures", () => {
  it("a failed save stays unsent, and a refresh does not send it", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("x", "mine"));
    assert.equal(view().status, "dirty");
    assert.match(view().error ?? "", /offline/);
    server.failWrites = false;
    await synced.refresh();
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x"]);
    assert.equal(view().status, "dirty");
    // Save sends what is already unsent.
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "mine"]);
    assert.equal(view().status, "synced");
  });

  it("a deleted server copy is never re-uploaded by later reads", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.rows.delete("a");
    await synced.refresh();
    await synced.idle();
    await synced.refresh();
    await synced.idle();
    assert.equal(server.rows.has("a"), false);
    assert.equal(view().dirty, true);
    // Save creates the copy again.
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x"]);
  });

  it("a read merges in the other device's changes but sends nothing", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("x", "mine"));
    server.failWrites = false;
    server.put("a", ["x", "theirs"]);
    const writesBefore = server.calls.filter((c) =>
      c.startsWith("write"),
    ).length;
    await synced.refresh();
    await synced.idle();
    assert.deepEqual(view().data.items, ["x", "theirs", "mine"]);
    assert.equal(view().status, "dirty");
    assert.equal(
      server.calls.filter((c) => c.startsWith("write")).length,
      writesBefore,
    );
    assert.deepEqual(server.rows.get("a")?.items, ["x", "theirs"]);
    // The merge is now based on the newer copy, so Save does not conflict.
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "theirs", "mine"]);
  });

  it("opening the app with unsent edits does not send them", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    server.put("a", ["x"]);
    server.session = "a";
    const first = createSyncedDoc(makeSpec(), { storage, transport });
    first.setAccount("a");
    await first.idle();
    server.failWrites = true;
    await first.commit(doc("x", "offline-edit"));
    first.dispose();
    server.failWrites = false;
    const reopened = createSyncedDoc(makeSpec(), { storage, transport });
    reopened.setAccount("a");
    await reopened.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x"]);
    assert.equal(get(reopened.view).status, "dirty");
    assert.deepEqual(get(reopened.view).data.items, ["x", "offline-edit"]);
  });

  it("the slot survives a reload", async () => {
    const storage = memorySlotStorage();
    const { transport } = fakeServer();
    const first = createSyncedDoc(makeSpec(), { storage, transport });
    first.setAccount(null);
    await first.commit(doc("kept"));
    first.dispose();
    const reloaded = createSyncedDoc(makeSpec(), { storage, transport });
    reloaded.setAccount(null);
    assert.deepEqual(get(reloaded.view).data.items, ["kept"]);
  });

  it("a failed storage write still updates this tab", async () => {
    const { synced, signIn, storage, view } = setup();
    storage.failWrites = true;
    signIn(null);
    await synced.commit(doc("memory-only"));
    assert.deepEqual(view().data.items, ["memory-only"]);
  });

  it("says when only this tab has the newest copy", async () => {
    const { synced, signIn, storage, view } = setup();
    signIn("alice");
    await synced.refresh();
    assert.equal(view().unstored, false);
    storage.failWrites = true;
    const saving = synced.commit(doc("edit"));
    // Before the server answers: closing the tab now would lose it.
    assert.equal(view().unstored, true);
    await saving;
    storage.failWrites = false;
    await synced.commit(doc("edit", "more"));
    assert.equal(view().unstored, false);
  });

  it("a guest save storage refused is reported, not saved", async () => {
    const { synced, signIn, storage, view } = setup();
    storage.failWrites = true;
    signIn(null);
    assert.deepEqual(await synced.commit(doc("memory-only")), {
      status: "local",
      stored: false,
      account: null,
    });
    assert.equal(view().error, GUEST_STORAGE_ERROR);
    // Saving again once storage works clears the warning.
    storage.failWrites = false;
    assert.deepEqual(await synced.commit(doc("memory-only")), {
      status: "local",
      stored: true,
      account: null,
    });
    assert.equal(view().error, null);
  });

  it("a guest answer storage refused is reported", async () => {
    const { synced, signIn, storage, view } = setup({ ask: true });
    signIn(null);
    await synced.commit(doc("stored"));
    await synced.commit(doc("draft"), { basedOn: doc("other") });
    assert.equal(view().status, "ask");
    storage.failWrites = true;
    assert.deepEqual(await synced.resolve("local"), {
      status: "local",
      stored: false,
      account: null,
    });
    assert.equal(view().error, GUEST_STORAGE_ERROR);
  });

  it("a guest save that asks reports refused storage", async () => {
    const { synced, signIn, storage, view } = setup({ ask: true });
    signIn(null);
    await synced.commit(doc("stored"));
    storage.failWrites = true;
    const result = await synced.commit(doc("draft"), {
      basedOn: doc("other"),
    });
    assert.equal(result.status, "ask");
    assert.equal(view().status, "ask");
    assert.equal(view().error, GUEST_STORAGE_ERROR);
  });

  it("a guest save publishes the view once", async () => {
    const { synced, signIn, storage, view } = setup();
    storage.failWrites = true;
    signIn(null);
    await synced.commit(doc("memory-only"));
    assert.equal(view().error, GUEST_STORAGE_ERROR);
    storage.failWrites = false;
    const seen: (string | null)[] = [];
    let primed = false;
    const stop = synced.view.subscribe((v) => {
      if (primed) seen.push(v.error);
    });
    primed = true;
    await synced.commit(doc("memory-only", "more"));
    stop();
    assert.deepEqual(seen, [null]);
  });
});

describe("accounts", () => {
  it("a late response for A lands in A's slot, never B's", async () => {
    const { synced, signIn, server, view, storage } = setup();
    server.put("a", ["a-data"]);
    server.put("b", ["b-data"]);
    const release = server.hold();
    signIn("a");
    await Promise.resolve();
    signIn("b"); // A's read is still in flight, answered for A's cookie
    release();
    await synced.idle();
    assert.equal(view().account, "b");
    assert.deepEqual(view().data.items, ["b-data"]);
    const aSlot = storage.read("lk:t:a") as { data: Doc } | null;
    assert.deepEqual(aSlot?.data.items, ["a-data"]);
  });

  it("a read answered for another session is dropped", async () => {
    const { synced, server, view, storage } = setup();
    server.put("b", ["b-data"]);
    server.session = "b"; // cookie changed; the client still thinks A
    synced.setAccount("a");
    await synced.idle();
    assert.equal(storage.read("lk:t:a"), null);
    assert.equal(storage.read("lk:t:b"), null);
    assert.equal(view().status, "loading");
  });

  it("A's unsent edits wait in A's slot and are not sent as B", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["a-data"]);
    signIn("a");
    await synced.idle();
    server.failReads = true;
    const release = server.hold();
    const pending = synced.commit(doc("a-data", "a-edit"));
    server.session = "b"; // cookie changes before the client notices
    release();
    await pending;
    assert.deepEqual(server.rows.get("a")?.items, ["a-data"]);
    assert.equal(server.rows.has("b"), false);
    assert.match(view().error ?? "", /403/);
    // Back on A, the edit is still unsent and waits for Save.
    server.failReads = false;
    synced.setAccount("b");
    server.session = "a";
    synced.setAccount("a");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["a-data"]);
    assert.equal(view().status, "dirty");
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["a-data", "a-edit"]);
  });

  it("guest data becomes the first copy when the account has none", async () => {
    const { synced, signIn, server, storage, view } = setup();
    signIn(null);
    await synced.commit(doc("guest-1"));
    signIn("a");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["guest-1"]);
    assert.equal(view().status, "synced");
    const guest = storage.read("lk:t:guest") as { data: Doc } | null;
    assert.deepEqual(guest?.data.items, []);
  });

  it("a second account does not take guest data already adopted", async () => {
    const { synced, signIn, server } = setup();
    signIn(null);
    await synced.commit(doc("guest-1"));
    signIn("a");
    await synced.idle();
    signIn(null);
    signIn("b");
    await synced.idle();
    assert.equal(server.rows.has("b"), false);
  });

  it("guest data meeting a server copy is merged and left unsent", async () => {
    const { synced, signIn, server, view, storage } = setup();
    server.put("a", ["server"]);
    signIn(null);
    await synced.commit(doc("guest-1"));
    signIn("a");
    await synced.idle();
    assert.deepEqual(view().data.items, ["server", "guest-1"]);
    assert.equal(view().status, "dirty");
    assert.deepEqual(server.rows.get("a")?.items, ["server"]);
    assert.equal(storage.read("lk:t:guest") === null, false);
    assert.deepEqual(
      (storage.read("lk:t:guest") as { data: Doc }).data.items,
      [],
    );
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["server", "guest-1"]);
  });

  it("guest data equal to the server copy changes nothing", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["same"]);
    signIn(null);
    await synced.commit(doc("same"));
    signIn("a");
    await synced.idle();
    assert.equal(view().status, "synced");
  });

  it("a spec that asks gets the guest-vs-server question", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["server"]);
    signIn(null);
    await synced.commit(doc("guest-1"));
    signIn("a");
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.deepEqual(view().data.items, ["guest-1"]);
    assert.deepEqual(view().remote?.items, ["server"]);
    await synced.resolve("local");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["guest-1"]);
  });

  it("signing out, editing, and signing back in asks about the guest copy", async () => {
    const { synced, signIn, server, view, storage } = setup({ ask: true });
    signIn("a");
    await synced.idle();
    await synced.commit(doc("saved"));
    await synced.idle();
    signIn(null);
    await synced.commit(doc("signed-out-edit"));
    signIn("a");
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.deepEqual(view().data.items, ["signed-out-edit"]);
    assert.deepEqual(view().remote?.items, ["saved"]);
    assert.deepEqual(
      (storage.read("lk:t:guest") as { data: Doc }).data.items,
      [],
    );
    // Nothing is sent until the user answers.
    assert.deepEqual(server.rows.get("a")?.items, ["saved"]);
    await synced.resolve("local");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["signed-out-edit"]);
  });

  it("guest data waits while the account has unsent edits", async () => {
    const { synced, signIn, server, view, storage } = setup({ ask: true });
    signIn("a");
    await synced.idle();
    await synced.commit(doc("saved"));
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("saved", "unsent"));
    server.failWrites = false;
    signIn(null);
    await synced.commit(doc("guest-1"));
    signIn("a");
    await synced.idle();
    assert.deepEqual(view().data.items, ["saved", "unsent"]);
    assert.equal(view().status, "dirty");
    assert.deepEqual((storage.read("lk:t:guest") as { data: Doc }).data.items, [
      "guest-1",
    ]);
  });

  it("explicit adoption replaces the account's copy", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["server"]);
    signIn("a");
    await synced.idle();
    signIn(null);
    await synced.commit(doc("guest-1"));
    // The sign-in read fails, so the guest copy is still waiting.
    server.failReads = true;
    signIn("a");
    await synced.idle();
    server.failReads = false;
    await synced.adoptGuest();
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["guest-1"]);
  });

  it("adoption empties the guest slot, and an empty guest changes nothing", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["server"]);
    signIn("a");
    await synced.idle();
    signIn(null);
    await synced.commit(doc("guest-1"));
    server.failReads = true;
    signIn("a");
    await synced.idle();
    server.failReads = false;
    await synced.adoptGuest();
    await synced.idle();
    await synced.adoptGuest();
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["guest-1"]);
    assert.deepEqual(view().data.items, ["guest-1"]);
    signIn(null);
    assert.deepEqual(view().data.items, []);
  });
});

describe("ask", () => {
  it("waits for the user, then keeps the chosen side", async () => {
    const mode = { ask: true };
    const { synced, signIn, server, view } = setup(mode);
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"));
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.deepEqual(view().remote?.items, ["theirs"]);
    await synced.resolve("local");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["mine"]);
    assert.equal(view().status, "synced");
  });

  it("taking this device's newer copy keeps it unsent", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("x", "other")); // another surface, not sent
    await synced.commit(doc("x", "draft"), { basedOn: doc("x") });
    assert.equal(view().status, "ask");
    assert.equal(view().remoteSource, "device");
    await synced.resolve("remote");
    assert.deepEqual(view().data.items, ["x", "other"]);
    assert.equal(view().dirty, true);
    server.failWrites = false;
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "other"]);
  });

  it("taking the server copy drops local edits", async () => {
    const mode = { ask: true };
    const { synced, signIn, server, view } = setup(mode);
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"));
    await synced.idle();
    await synced.resolve("remote");
    await synced.idle();
    assert.deepEqual(view().data.items, ["theirs"]);
    assert.equal(view().status, "synced");
  });
});

describe("save answers and attachments", () => {
  it("a spec that does not answer ask on save keeps the other copy", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    const baseSpec = makeSpec();
    const synced = createSyncedDoc(
      defineSyncedDocSpec<Doc>({
        ...baseSpec,
        saveAnswersAsk: false,
        merge: (base, local, remote) => {
          const merged = unionMerge(base, local, remote);
          return merged.items.length > 2 ? "ask" : merged;
        },
      }),
      { storage, transport },
    );
    server.session = "a";
    server.put("a", ["a"]);
    synced.setAccount("a");
    await synced.idle();
    server.put("a", ["a", "c"]);

    const first = await synced.commit(doc("a", "b"));
    await synced.idle();
    assert.equal(first.status, "ask");
    assert.deepEqual(server.rows.get("a")?.items, ["a", "c"]);
    const writes = server.calls.filter((call) =>
      call.startsWith("write"),
    ).length;

    const second = await synced.commit(doc("a", "b"));
    await synced.idle();
    assert.equal(second.status, "ask");
    assert.equal(
      server.calls.filter((call) => call.startsWith("write")).length,
      writes,
    );
    assert.deepEqual(server.rows.get("a")?.items, ["a", "c"]);
    assert.deepEqual(get(synced.view).data.items, ["a", "b"]);

    await synced.resolve("local");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["a", "b"]);
    assert.equal(get(synced.view).status, "synced");
  });

  it("a later save that fits clears the ask and sends the merge", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    const baseSpec = makeSpec();
    const synced = createSyncedDoc(
      defineSyncedDocSpec<Doc>({
        ...baseSpec,
        saveAnswersAsk: false,
        merge: (base, local, remote) => {
          const merged = unionMerge(base, local, remote);
          return merged.items.length > 2 ? "ask" : merged;
        },
      }),
      { storage, transport },
    );
    server.session = "a";
    server.put("a", ["a"]);
    synced.setAccount("a");
    await synced.idle();
    server.put("a", ["a", "c"]);
    await synced.commit(doc("a", "b"));
    await synced.idle();
    assert.equal(get(synced.view).status, "ask");

    // Dropping "a" locally and keeping "b" fits with the remote's "c".
    const fitted = await synced.commit(doc("b"));
    await synced.idle();
    assert.notEqual(fitted.status, "ask");
    assert.deepEqual(server.rows.get("a")?.items, ["c", "b"]);
    assert.deepEqual(get(synced.view).data.items, ["c", "b"]);
    assert.equal(get(synced.view).status, "synced");
  });

  it("saving while asked sends the saved copy", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"));
    await synced.idle();
    assert.equal(view().status, "ask");
    await synced.commit(doc("mine", "more"));
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["mine", "more"]);
    assert.equal(view().status, "synced");
  });

  it("an attachment queued onto an in-flight save of the same data is sent", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "y"));
    for (
      let i = 0;
      i < 20 && !server.calls.some((call) => call.startsWith("write"));
      i++
    ) {
      await Promise.resolve();
    }
    assert.ok(server.calls.some((call) => call.startsWith("write")));
    const second = synced.commit(doc("x", "y"), { attach: { weapons: [1] } });
    assert.deepEqual(server.attached, []);
    release();
    await first;
    await second;
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "y"]);
    assert.deepEqual(server.attached, [{ weapons: [1] }]);
    assert.equal(view().status, "synced");
  });

  it("an attachment sent while a question is open isn't sent again", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "import"), {
      attach: { weapons: [1] },
    });
    for (let i = 0; i < 20 && !server.calls.includes("write:a:r1"); i++)
      await Promise.resolve();
    assert.ok(server.calls.includes("write:a:r1"));
    await synced.commit(doc("x", "draft"), { basedOn: doc("x") });
    assert.equal(view().remoteSource, "device");
    release();
    await first;
    await synced.idle();
    assert.deepEqual(server.attached, [{ weapons: [1] }]);
    await synced.resolve("remote");
    // This copy predates the write, so its next save asks about the server's.
    await synced.commit(doc("x", "import", "later"));
    assert.equal(view().remoteSource, "server");
    await synced.resolve("local");
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["x", "import", "later"]);
    assert.deepEqual(server.attached, [{ weapons: [1] }]);
  });

  it("adopts the canonical roster from an accepted write and clears its attachment", async () => {
    const { server, transport } = fakeServer();
    server.session = "a";
    server.put("a", ["original"]);
    const synced = createSyncedDoc(makeSpec({ ask: true }), {
      storage: memorySlotStorage(),
      transport: {
        ...transport,
        async write(wire, baseRev, account, attach) {
          const canonical = [...(wire as string[]), "preserved"];
          const result = await transport.write(
            canonical,
            baseRev,
            account,
            attach,
          );
          return result.status === "written"
            ? { ...result, wire: canonical }
            : result;
        },
      },
    });
    synced.setAccount("a");
    await synced.idle();
    const result = await synced.commit(doc("imported"), {
      attach: { weapons: [] },
    });
    assert.equal(result.status, "sent");
    assert.deepEqual(get(synced.view).data, doc("imported", "preserved"));
    assert.equal(get(synced.view).status, "synced");
    await synced.refresh();
    assert.equal(get(synced.view).status, "synced");
    assert.equal(server.attached.length, 1);
  });

  it("an attachment rides one write, even with no data change", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    await synced.commit(doc("x"), { attach: { weapons: [1] } });
    await synced.idle();
    assert.deepEqual(server.attached, [{ weapons: [1] }]);
    await synced.commit(doc("x", "y"));
    await synced.idle();
    assert.equal(server.attached.length, 1);
  });

  it("a retry keeps the attachment's id, and choosing it over the server's copy renews it", async () => {
    const mode = { ask: true };
    const { server, synced } = setup(mode);
    server.session = "a";
    server.put("a", ["x"]);
    synced.setAccount("a");
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("mine"), { attach: { weapons: [1] } });
    await synced.commit(doc("mine"));
    const [first, retry] = server.attachIds;
    assert.equal(typeof first, "string");
    assert.equal(retry, first);

    server.failWrites = false;
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"));
    assert.equal(get(synced.view).status, "ask");
    await synced.resolve("local");
    assert.notEqual(server.attachIds.at(-1), first);
    assert.equal(server.attached.at(-1)?.weapons instanceof Array, true);

    // Save answers the question too.
    server.failWrites = true;
    await synced.commit(doc("again"), { attach: { weapons: [2] } });
    const third = server.attachIds.at(-1);
    server.failWrites = false;
    server.put("a", ["theirs again"]);
    await synced.commit(doc("again"));
    assert.equal(get(synced.view).status, "ask");
    await synced.commit(doc("again"));
    assert.notEqual(server.attachIds.at(-1), third);
    assert.deepEqual(server.rows.get("a")?.items, ["again"]);
  });

  it("another tab reading a write before its reply doesn't leave the attachment waiting", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    const synced = createSyncedDoc(makeSpec(), { storage, transport });
    server.session = "a";
    server.put("a", ["x"]);
    synced.setAccount("a");
    await synced.idle();
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    const slow = createSyncedDoc(makeSpec(), {
      storage,
      transport: {
        ...transport,
        async write(...args) {
          const result = await transport.write(...args);
          await held;
          return result;
        },
      },
    });
    slow.setAccount("a");
    await slow.idle();
    const saving = slow.commit(doc("x", "y"), { attach: { weapons: [1] } });
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await synced.refresh();
    answer();
    assert.equal((await saving).status, "sent");
    assert.equal(get(slow.view).dirty, false);
    await synced.commit(get(synced.view).data);
    assert.equal(server.attached.length, 1);
    slow.dispose();
  });

  it("a conflict whose data already matches still sends the attachment", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["x"]); // same data, newer revision
    await synced.commit(doc("x"), { attach: { weapons: [1] } });
    await synced.idle();
    assert.ok(server.calls.includes("write:a:r2"));
    assert.equal(server.rows.get("a")?.rev, "r3");
    assert.equal(view().status, "synced");
    await synced.commit(doc("x", "y"));
    await synced.idle();
    assert.equal(server.attached.length, 2); // r1 rejected, r2 written
  });
});

describe("other tabs", () => {
  it("a change to the active slot updates the view", async () => {
    const { synced, signIn, storage, view } = setup();
    signIn(null);
    storage.emit("lk:t:guest", {
      v: 1,
      data: { items: ["from-tab"], pick: null },
      base: null,
      baseRev: null,
      dirty: false,
    });
    assert.deepEqual(view().data.items, ["from-tab"]);
    synced.dispose();
  });

  it("a read never replaces another tab's unsent edits it has not seen yet", async () => {
    const { synced, signIn, server, storage, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    // Another tab stored offline edits; its storage event has not arrived.
    storage.entries.set(
      "lk:t:a",
      JSON.stringify({
        v: 1,
        data: { items: ["x", "mine"], pick: null },
        base: { items: ["x"], pick: null },
        baseRev: "r1",
        dirty: true,
      }),
    );
    server.put("a", ["x", "theirs"]);
    await synced.refresh();
    await synced.idle();
    assert.deepEqual(view().data.items, ["x", "theirs", "mine"]);
    assert.equal(view().dirty, true);
    assert.deepEqual(server.rows.get("a")?.items, ["x", "theirs"]);
    synced.dispose();
  });

  it("a late rejection never takes the slot back past another tab's save", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    // Tab 1's write answers only when released, after tab 0 has saved.
    let releaseLate!: () => void;
    const late = new Promise<void>((r) => (releaseLate = r));
    const delayed: typeof transport = {
      read: transport.read,
      write: async (...args) => {
        const res = await transport.write(...args);
        await late;
        return res;
      },
    };
    const tab0 = createSyncedDoc(makeSpec(), { storage, transport });
    const tab1 = createSyncedDoc(makeSpec(), { storage, transport: delayed });
    server.put("a", ["x"]);
    server.session = "a";
    tab0.setAccount("a");
    tab1.setAccount("a");
    await tab0.idle();
    await tab1.idle();
    server.put("a", ["x", "device"]); // tab 1's write will be rejected
    const pending = tab1.commit(doc("x", "t1"));
    await Promise.resolve();
    await Promise.resolve();
    await tab0.commit(doc("x", "t0"));
    await tab0.idle();
    const saved = server.rows.get("a")!.items;
    releaseLate();
    await pending;
    await tab1.idle();
    await tab0.idle();
    // The rejection carried the older copy; the slot keeps the newer save.
    for (const item of saved)
      assert.ok(get(tab1.view).data.items.includes(item));
    assert.deepEqual(server.rows.get("a")?.items, saved);
    tab0.dispose();
    tab1.dispose();
  });
});

describe("a save without a reply, and another tab", () => {
  /** Two tabs on one storage; the first one's writes can be refused. */
  function twoTabs(mode?: { ask: boolean }) {
    const shared = memorySlotStorage();
    const { server, transport } = fakeServer();
    const first = {
      refused: false,
      loseReply: false,
      reply: Promise.resolve(),
    };
    const here = createSyncedDoc(makeSpec(mode), {
      storage: {
        ...shared,
        write: (key, value) => !first.refused && shared.write(key, value),
      },
      transport: {
        ...transport,
        async write(...args) {
          const res = await transport.write(...args);
          await first.reply;
          return first.loseReply
            ? { status: "error", message: "timeout" }
            : res;
        },
      },
    });
    const other = createSyncedDoc(makeSpec(mode), {
      storage: shared,
      transport,
    });
    server.session = "a";
    return { shared, server, first, here, other };
  }

  /** `here` saved t1, which its storage refused; `other` saved t2 without it. */
  async function unrelated(mode?: { ask: boolean }) {
    const tabs = twoTabs(mode);
    const { server, first, here, other } = tabs;
    server.failReads = true;
    here.setAccount("a");
    other.setAccount("a");
    await here.idle();
    await other.idle();
    first.refused = true;
    first.loseReply = true;
    await here.commit(doc("t1"));
    server.failWrites = true;
    await other.commit(doc("t2"));
    server.failWrites = false;
    server.failReads = false;
    first.refused = false;
    first.loseReply = false;
    await here.refresh();
    return tabs;
  }

  it("keeps what the other tab never had", async () => {
    const { server, other } = await unrelated();
    await other.commit(get(other.view).data);
    assert.deepEqual(server.rows.get("a")?.items.toSorted(), ["t1", "t2"]);
  });

  it("asks before replacing it, when the document asks", async () => {
    const { here } = await unrelated({ ask: true });
    assert.equal(get(here.view).status, "ask");
    assert.deepEqual(get(here.view).remote?.items, ["t1"]);
  });

  it("keeps a removal the other tab made after seeing the save", async () => {
    const { server, first, here, other } = twoTabs();
    here.setAccount("a");
    await here.idle();
    first.loseReply = true;
    await here.commit(doc("keep", "mistake"));
    first.loseReply = false;
    server.failReads = true;
    other.setAccount("a");
    await other.idle();
    server.failWrites = true;
    await other.commit(doc("keep"));
    server.failWrites = false;
    server.failReads = false;
    await here.refresh();
    await here.commit(get(here.view).data);
    assert.deepEqual(server.rows.get("a")?.items, ["keep"]);
  });

  it("keeps it when the other tab saved before the reply was lost", async () => {
    const { server, first, here, other } = twoTabs();
    server.failReads = true;
    here.setAccount("a");
    other.setAccount("a");
    await here.idle();
    await other.idle();
    let answer!: () => void;
    first.reply = new Promise((done) => (answer = done));
    first.refused = true;
    first.loseReply = true;
    const saving = here.commit(doc("t1"));
    while (!server.rows.has("a")) await Promise.resolve();
    server.failWrites = true;
    await other.commit(doc("t2"));
    answer();
    await saving;
    server.failWrites = false;
    server.failReads = false;
    first.refused = false;
    first.loseReply = false;
    await here.refresh();
    await other.commit(get(other.view).data);
    assert.deepEqual(server.rows.get("a")?.items.toSorted(), ["t1", "t2"]);
  });

  it("keeps a removal made from the last copy storage took", async () => {
    const { server, first, here, other } = twoTabs();
    here.setAccount("a");
    await here.idle();
    first.loseReply = true;
    await here.commit(doc("keep", "mistake"));
    first.loseReply = false;
    first.refused = true;
    server.failReads = true;
    server.failWrites = true;
    await here.commit(doc("keep", "mistake", "refused"));
    other.setAccount("a");
    await other.idle();
    await other.commit(doc("keep"));
    server.failWrites = false;
    server.failReads = false;
    first.refused = false;
    await here.refresh();
    await here.commit(get(here.view).data);
    assert.deepEqual(server.rows.get("a")?.items, ["keep"]);
  });

  it("keeps it after another tab signed out and removed this browser's copy", async () => {
    const { server, first, here, other } = twoTabs();
    here.setAccount("a");
    await here.idle();
    first.loseReply = true;
    await here.commit(doc("t1"));
    first.loseReply = false;
    await other.discard("a");
    here.setAccount(null);
    await here.idle();
    server.failReads = true;
    server.failWrites = true;
    here.setAccount("a");
    await here.idle();
    await here.commit(doc("t2"));
    server.failReads = false;
    server.failWrites = false;
    await here.refresh();
    await here.commit(get(here.view).data);
    assert.deepEqual(server.rows.get("a")?.items.toSorted(), ["t1", "t2"]);
  });

  for (const seenBy of ["storage event", "next read of storage"]) {
    it(`keeps it when that sign-out came before the reply was lost (${seenBy})`, async () => {
      const { shared, server, first, here, other } = twoTabs();
      here.setAccount("a");
      await here.idle();
      let answer!: () => void;
      first.reply = new Promise((done) => (answer = done));
      first.loseReply = true;
      const saving = here.commit(doc("t1"));
      while (!server.rows.has("a")) await Promise.resolve();
      await other.discard("a");
      if (seenBy === "storage event") shared.emit("lk:t:a", null);
      answer();
      await saving;
      first.loseReply = false;
      here.setAccount(null);
      server.failReads = true;
      server.failWrites = true;
      here.setAccount("a");
      await here.idle();
      await here.commit(doc("t2"));
      server.failReads = false;
      server.failWrites = false;
      await here.refresh();
      await here.commit(get(here.view).data);
      assert.deepEqual(server.rows.get("a")?.items.toSorted(), ["t1", "t2"]);
    });
  }

  for (const loseReply of [true, false]) {
    it(`keeps it when this tab signs out and back in before the ${loseReply ? "reply is lost" : "reply"}`, async () => {
      const { server, first, here } = twoTabs();
      here.setAccount("a");
      await here.idle();
      let answer!: () => void;
      first.reply = new Promise((done) => (answer = done));
      first.loseReply = loseReply;
      const saving = here.commit(doc("t1"));
      while (!server.rows.has("a")) await Promise.resolve();
      void here.discard("a");
      here.setAccount("a");
      const next = here.commit(doc("t2"));
      answer();
      await saving;
      first.loseReply = false;
      await next;
      await here.refresh();
      await here.commit(get(here.view).data);
      assert.deepEqual(server.rows.get("a")?.items.toSorted(), ["t1", "t2"]);
    });
  }
});

describe("commit result", () => {
  it("a guest save is local", async () => {
    const { synced, signIn } = setup();
    signIn(null);
    assert.deepEqual(await synced.commit(doc("a")), {
      status: "local",
      stored: true,
      account: null,
    });
  });

  it("an unchanged save sends nothing", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    assert.deepEqual(await synced.commit(doc("x")), {
      status: "unchanged",
      account: "a",
    });
    assert.equal(server.calls.filter((c) => c.startsWith("write")).length, 0);
  });

  it("a conflict merges and resolves sent with the final revision", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["x", "other-device"]);
    const result = await synced.commit(doc("x", "mine"));
    assert.deepEqual(server.rows.get("a")?.items, [
      "x",
      "other-device",
      "mine",
    ]);
    assert.deepEqual(result, {
      status: "sent",
      rev: server.rows.get("a")?.rev,
      account: "a",
    });
  });

  it("a network failure resolves unsent", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    assert.deepEqual(await synced.commit(doc("x", "mine")), {
      status: "unsent",
      stored: true,
      error: "offline",
      account: "a",
    });
  });

  it("a failed send says whether this device stored the save", async () => {
    const { synced, signIn, server, storage, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    storage.failWrites = true;
    const refused = { status: "unsent", error: "offline", account: "a" };
    assert.deepEqual(await synced.commit(doc("x", "mine")), {
      ...refused,
      stored: false,
    });
    // Still held by this tab, and still refused on a second try.
    assert.deepEqual(await synced.commit(view().data), {
      ...refused,
      stored: false,
    });
    storage.failWrites = false;
    assert.deepEqual(await synced.commit(view().data), {
      ...refused,
      stored: true,
    });
    storage.failWrites = true;
    server.failWrites = false;
    assert.equal((await synced.commit(view().data)).status, "sent");
    assert.deepEqual(server.rows.get("a")?.items, ["x", "mine"]);
  });

  it("an account switch while a push is waiting resolves unsent", async () => {
    const { synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const pending = synced.commit(doc("x", "edit"));
    signIn("b");
    assert.deepEqual(await pending, {
      status: "unsent",
      stored: true,
      error: null,
      account: "a",
    });
    assert.deepEqual(server.rows.get("a")?.items, ["x"]);
    signIn("a");
    await synced.idle();
    assert.equal(view().account, "a");
    assert.equal(view().dirty, true);
    assert.deepEqual(view().data.items, ["x", "edit"]);
  });

  it("a save superseded before its push resolves with the newer push", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "1"));
    const second = synced.commit(doc("x", "1", "2"));
    release();
    const [earlier, later] = await Promise.all([first, second]);
    assert.equal(earlier.status, "sent");
    assert.equal(later.status, "sent");
    if (earlier.status === "sent" && later.status === "sent") {
      assert.equal(earlier.rev, later.rev);
      assert.equal(earlier.rev, server.rows.get("a")?.rev);
    }
    assert.equal(earlier.account, "a");
    assert.deepEqual(server.rows.get("a")?.items, ["x", "1", "2"]);
  });

  it("a spec that asks resolves ask", async () => {
    const { synced, signIn, server } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    assert.deepEqual(await synced.commit(doc("mine")), {
      status: "ask",
      account: "a",
    });
  });
});

describe("unionMerge", () => {
  it("keeps a remote deletion of an unchanged base item", () => {
    assert.deepEqual(unionMerge(doc("x"), doc("x"), doc()).items, []);
  });
});

describe("durable questions", () => {
  it("a failed account write does not drop the guest slot", async () => {
    const { storage, synced, signIn } = setup();
    signIn(null);
    await synced.commit(doc("guest-1"));
    storage.failWrites = true;
    signIn("a");
    await synced.idle();
    const guest = storage.read("lk:t:guest") as { data: Doc } | null;
    assert.deepEqual(guest?.data.items, ["guest-1"]);
  });

  it("guest data taken while storage was full is not offered again", async () => {
    const { storage, synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn(null);
    await synced.commit(doc("guest-1"));
    storage.failWrites = true;
    signIn("a");
    await synced.idle();
    await synced.commit(view().data);
    // Removed on purpose: the guest copy must not bring it back.
    await synced.commit(doc("x"));
    await synced.refresh();
    assert.deepEqual(view().data.items, ["x"]);
    assert.equal(view().dirty, false);
  });

  it("guest edits made after a full-storage sign-in are kept", async () => {
    const { storage, synced, signIn, server, view } = setup();
    server.put("a", ["x"]);
    signIn(null);
    await synced.commit(doc("guest-1"));
    storage.failWrites = true;
    signIn("a");
    await synced.idle();
    signIn(null);
    storage.failWrites = false;
    await synced.commit(doc("guest-1", "guest-2"));
    server.failReads = true;
    signIn("a");
    await synced.idle();
    await synced.commit(view().data);
    signIn(null);
    assert.deepEqual(view().data.items, ["guest-1", "guest-2"]);
  });

  it("a full-storage cleanup keeps the guest's other copy", async () => {
    const { storage, synced, signIn, server, view } = setup({ ask: true });
    signIn(null);
    await synced.commit(doc("guest-1"));
    storage.failWrites = true;
    server.failWrites = true;
    signIn("a");
    await synced.idle();
    signIn(null);
    storage.failWrites = false;
    // Two guest editors diverge: one copy is the one A took, the other is new.
    await synced.commit(doc("guest-2"));
    await synced.commit(doc("guest-1"), { basedOn: doc("older") });
    assert.deepEqual(view().remote?.items, ["guest-2"]);
    server.failReads = true;
    server.failWrites = false;
    signIn("a");
    await synced.idle();
    assert.equal((await synced.commit(view().data)).status, "sent");
    signIn(null);
    assert.deepEqual(view().remote?.items, ["guest-2"]);
  });

  for (const arrives of ["with", "before"]) {
    it(`keeps guest data another tab's account slot lacks, ${arrives} its event`, async () => {
      const { storage, synced, signIn, server, view } = setup();
      server.put("a", ["x"]);
      signIn(null);
      await synced.commit(doc("guest-1"));
      storage.failWrites = true;
      signIn("a");
      await synced.idle();
      assert.deepEqual([...view().data.items].sort(), ["guest-1", "x"]);
      storage.failWrites = false;
      // The other tab read the server but never took the guest copy.
      const other = {
        schemaVersion: 1,
        data: doc("x"),
        server: { state: "known", data: doc("x"), rev: "r1" },
        dirty: false,
      };
      if (arrives === "with") storage.emit("lk:t:a", other);
      else storage.write("lk:t:a", other);
      assert.equal(
        (await synced.commit(doc("x", "y"), { basedOn: doc("x") })).status,
        "sent",
      );
      assert.deepEqual(server.rows.get("a")?.items, ["x", "y"]);
      signIn(null);
      assert.deepEqual(view().data.items, ["guest-1"]);
    });
  }

  it("a read that finishes after sign-out does not clear the guest slot", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["server"]);
    signIn(null);
    await synced.commit(doc("guest-1"));
    const release = server.hold();
    signIn("a");
    // The read must be in flight for A before the sign-out, or it never runs.
    for (let i = 0; i < 20 && !server.calls.includes("read:a"); i++) {
      await Promise.resolve();
    }
    assert.ok(server.calls.includes("read:a"));
    signIn(null);
    await synced.commit(doc("guest-1", "more"));
    release();
    await synced.idle();
    assert.equal(view().account, null);
    assert.deepEqual(view().data.items, ["guest-1", "more"]);
  });

  it("a guest draft that conflicts keeps both copies", async () => {
    const { synced, signIn, view } = setup({ ask: true });
    signIn(null);
    await synced.commit(doc("stored"));
    const result = await synced.commit(doc("draft"), { basedOn: doc("other") });
    assert.equal(result.status, "ask");
    assert.deepEqual(view().data.items, ["draft"]);
    assert.deepEqual(view().remote?.items, ["stored"]);
  });

  it("a guest save leaves an open device question in place", async () => {
    const storage = memorySlotStorage();
    const { transport } = fakeServer();
    const baseSpec = makeSpec();
    const synced = createSyncedDoc(
      defineSyncedDocSpec<Doc>({
        ...baseSpec,
        saveAnswersAsk: false,
        merge: () => "ask",
      }),
      { storage, transport },
    );
    synced.setAccount(null);
    await synced.commit(doc("stored"));
    const asked = await synced.commit(doc("draft"), { basedOn: doc("other") });
    assert.equal(asked.status, "ask");

    // Dismiss leaves the question open. Save must not drop the other copy.
    const again = await synced.commit(doc("draft"), { basedOn: doc("draft") });
    assert.equal(again.status, "ask");
    assert.deepEqual(get(synced.view).data.items, ["draft"]);
    assert.deepEqual(get(synced.view).remote?.items, ["stored"]);
    const stored = storage.read("lk:t:guest") as {
      ask?: { remote: Doc };
    };
    assert.deepEqual(stored.ask?.remote.items, ["stored"]);
    synced.dispose();
  });

  it("a guest save that fits clears the device question", async () => {
    const { transport } = fakeServer();
    const baseSpec = makeSpec();
    const synced = createSyncedDoc(
      defineSyncedDocSpec<Doc>({
        ...baseSpec,
        saveAnswersAsk: false,
        merge: (base, local, remote) =>
          local.items.includes("draft")
            ? "ask"
            : unionMerge(base, local, remote),
      }),
      { storage: memorySlotStorage(), transport },
    );
    synced.setAccount(null);
    await synced.commit(doc("stored"));
    const asked = await synced.commit(doc("draft"), { basedOn: doc("other") });
    assert.equal(asked.status, "ask");

    const fitted = await synced.commit(doc("fit"), { basedOn: doc("draft") });
    assert.equal(fitted.status, "local");
    assert.equal(get(synced.view).status, "local");
    assert.equal(get(synced.view).remote, null);
    assert.deepEqual(get(synced.view).data.items, ["stored", "fit"]);
    synced.dispose();
  });

  it("a device question keeps both copies across a reload", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    server.session = "a";
    server.put("a", ["x"]);
    const first = createSyncedDoc(makeSpec({ ask: true }), {
      storage,
      transport,
    });
    first.setAccount("a");
    await first.idle();
    server.failWrites = true;
    await first.commit(doc("x", "stored"));
    await first.commit(doc("x", "draft"), { basedOn: doc("x") });
    assert.equal(get(first.view).status, "ask");
    first.dispose();
    const reopened = createSyncedDoc(makeSpec({ ask: true }), {
      storage,
      transport,
    });
    reopened.setAccount("a");
    assert.equal(get(reopened.view).status, "ask");
    assert.deepEqual(get(reopened.view).data.items, ["x", "draft"]);
    assert.deepEqual(get(reopened.view).remote?.items, ["x", "stored"]);
    await reopened.idle();
    reopened.dispose();
  });

  it("an answer for an earlier conflict does not resolve its replacement", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["base"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["first"]);
    await synced.commit(doc("mine"));
    await synced.idle();
    const first = view().remote;
    assert.deepEqual(first?.items, ["first"]);
    server.put("a", ["second"]);
    await synced.refresh();
    await synced.idle();
    assert.deepEqual(view().remote?.items, ["second"]);
    const result = await synced.resolve("remote", first ?? undefined);
    assert.equal(result.status, "unchanged");
    assert.deepEqual(view().data.items, ["mine"]);
    assert.deepEqual(view().remote?.items, ["second"]);
  });
});

describe("open device questions", () => {
  /** Union merge that asks once the result is over three items. */
  function cappedSpec() {
    return defineSyncedDocSpec<Doc>({
      ...makeSpec(),
      saveAnswersAsk: false,
      merge: (base, local, remote) => {
        const merged = unionMerge(base, local, remote);
        return merged.items.length > 3 ? "ask" : merged;
      },
    });
  }

  it("a guest slot with an open question is not adopted on sign-in", async () => {
    const { synced, signIn, server, storage } = setup({ ask: true });
    signIn(null);
    await synced.commit(doc("stored"));
    await synced.commit(doc("draft"), { basedOn: doc("other") });
    signIn("a");
    await synced.idle();
    assert.equal(server.rows.has("a"), false);
    const guest = storage.read("lk:t:guest") as {
      data: Doc;
      ask?: { remote: Doc };
    };
    assert.deepEqual(guest.data.items, ["draft"]);
    assert.deepEqual(guest.ask?.remote.items, ["stored"]);
  });

  it("saving the unchanged draft keeps the question's own base", async () => {
    const synced = createSyncedDoc(cappedSpec(), {
      storage: memorySlotStorage(),
      transport: fakeServer().transport,
    });
    synced.setAccount(null);
    await synced.commit(doc("x", "s1", "s2"));
    const asked = await synced.commit(doc("x", "d1", "d2"), {
      basedOn: doc("x"),
    });
    assert.equal(asked.status, "ask");
    // The editor adopted its own draft, so its base now holds its additions.
    const again = await synced.commit(doc("x", "d1", "d2"), {
      basedOn: doc("x", "d1", "d2"),
    });
    assert.equal(again.status, "ask");
    assert.deepEqual(get(synced.view).data.items, ["x", "d1", "d2"]);
    assert.deepEqual(get(synced.view).remote?.items, ["x", "s1", "s2"]);
    synced.dispose();
  });

  it("saving an older draft during a question keeps the other saved edits", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const draftBase = view().data;
    // Another page saves; the server has moved, so the player is asked.
    server.put("a", ["x", "server"]);
    await synced.commit(doc("x", "saved"));
    assert.equal(view().status, "ask");
    // The draft never contained "saved": it may answer for the server's copy,
    // not drop that edit unasked.
    const result = await synced.commit(doc("x", "draft"), {
      basedOn: draftBase,
    });
    assert.equal(result.status, "ask");
    assert.deepEqual(view().data.items, ["x", "draft"]);
    assert.deepEqual(view().remote?.items, ["x", "saved"]);
    assert.equal(view().remoteSource, "device");
    await synced.resolve("remote");
    await synced.commit(view().data);
    assert.deepEqual(server.rows.get("a")?.items, ["x", "saved"]);
  });

  it("a question asked while a write is in flight survives the write", async () => {
    const { synced, signIn, server, storage, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const first = synced.commit(doc("x", "1"));
    for (let i = 0; i < 20 && !server.calls.includes("write:a:r1"); i++) {
      await Promise.resolve();
    }
    assert.ok(server.calls.includes("write:a:r1"));
    const asked = await synced.commit(doc("x", "draft"), {
      basedOn: doc("x"),
    });
    assert.equal(asked.status, "ask");
    release();
    await first;
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.deepEqual(view().remote?.items, ["x", "1"]);
    const stored = storage.read("lk:t:a") as { ask?: { source: string } };
    assert.equal(stored.ask?.source, "device");
  });

  it("a read keeps an open device question and its other copy", async () => {
    const { synced, signIn, server, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.failWrites = true;
    await synced.commit(doc("x", "other"));
    await synced.commit(doc("x", "draft"), { basedOn: doc("x") });
    assert.equal(view().remoteSource, "device");
    server.failWrites = false;
    server.put("a", ["x", "theirs"]);
    await synced.refresh();
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.equal(view().remoteSource, "device");
    assert.deepEqual(view().remote?.items, ["x", "other"]);
    assert.deepEqual(view().data.items, ["x", "draft"]);
  });

  it("a question stored by another tab while inactive asks on activation", async () => {
    const { synced, signIn, storage, view } = setup();
    signIn(null);
    storage.emit("lk:t:a", {
      v: 1,
      data: { items: ["mine"], pick: null },
      dirty: true,
      server: { state: "unseen" },
      ask: {
        source: "device",
        remote: { items: ["other"], pick: null },
        server: { state: "unseen" },
        dirty: true,
      },
    });
    signIn("a");
    assert.equal(view().status, "ask");
    assert.deepEqual(view().remote?.items, ["other"]);
    synced.dispose();
  });

  it("an answer reads the question another tab stored", async () => {
    const { synced, signIn, server, storage, view } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"));
    await synced.idle();
    assert.deepEqual(view().remote?.items, ["theirs"]);
    // Another tab replaced the question; its event has not arrived.
    storage.entries.set(
      "lk:t:a",
      JSON.stringify({
        v: 1,
        data: { items: ["mine"], pick: null },
        dirty: true,
        server: {
          state: "tracked",
          base: { items: ["x"], pick: null },
          rev: "r1",
        },
        ask: {
          source: "server",
          remote: { items: ["second"], pick: null },
          rev: "r9",
        },
      }),
    );
    const result = await synced.resolve("remote", doc("theirs"));
    assert.equal(result.status, "unchanged");
    assert.deepEqual(view().data.items, ["mine"]);
    assert.deepEqual(view().remote?.items, ["second"]);
    synced.dispose();
  });
});

describe("attachments and answers", () => {
  it("taking the server copy drops the attachment for the local copy", async () => {
    const { synced, signIn, server, storage } = setup({ ask: true });
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.put("a", ["theirs"]);
    await synced.commit(doc("mine"), { attach: { weapons: [1] } });
    await synced.idle();
    const sentWith = server.attached.length;
    await synced.resolve("remote");
    const stored = storage.read("lk:t:a") as { attach?: unknown };
    assert.equal(stored.attach, undefined);
    await synced.commit(doc("theirs", "new"));
    await synced.idle();
    assert.equal(server.attached.length, sentWith);
    assert.deepEqual(server.rows.get("a")?.items, ["theirs", "new"]);
  });
});

describe("guest question on a returning account", () => {
  /** Union merge that asks once the result is over three items. */
  function cappedSpec() {
    return defineSyncedDocSpec<Doc>({
      ...makeSpec(),
      saveAnswersAsk: false,
      merge: (base, local, remote) => {
        const merged = unionMerge(base, local, remote);
        return merged.items.length > 3 ? "ask" : merged;
      },
    });
  }

  /** Account "a" synced at s1..s3, then signed out with one guest item. */
  async function asked() {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    const open = () => createSyncedDoc(cappedSpec(), { storage, transport });
    const synced = open();
    const signIn = (id: string | null) => {
      server.session = id;
      synced.setAccount(id);
    };
    server.put("a", ["s1", "s2", "s3"]);
    signIn("a");
    await synced.idle();
    signIn(null);
    await synced.commit(doc("g"));
    signIn("a");
    await synced.idle();
    const view = () => get(synced.view);
    assert.equal(view().status, "ask");
    return { storage, server, synced, open, view };
  }

  it("Save never counts the account's server items as removed", async () => {
    const { server, synced, view } = await asked();
    const again = await synced.commit(view().data);
    await synced.idle();
    assert.equal(again.status, "ask");
    assert.equal(view().status, "ask");
    assert.deepEqual(server.rows.get("a")?.items, ["s1", "s2", "s3"]);
    synced.dispose();
  });

  it("the question's base survives a reload", async () => {
    const { server, synced, open } = await asked();
    synced.dispose();
    const reopened = open();
    server.session = "a";
    reopened.setAccount("a");
    await reopened.idle();
    const again = await reopened.commit(get(reopened.view).data);
    await reopened.idle();
    assert.equal(again.status, "ask");
    assert.deepEqual(server.rows.get("a")?.items, ["s1", "s2", "s3"]);
    reopened.dispose();
  });

  it("a later read keeps asking while the union is still too big", async () => {
    const { server, synced, view } = await asked();
    server.put("a", ["s1", "s2", "s4"]);
    await synced.refresh();
    await synced.idle();
    assert.equal(view().status, "ask");
    assert.deepEqual(view().remote?.items, ["s1", "s2", "s4"]);
    const again = await synced.commit(view().data);
    assert.equal(again.status, "ask");
    assert.deepEqual(server.rows.get("a")?.items, ["s1", "s2", "s4"]);
    synced.dispose();
  });

  it("a later read that now fits merges quietly and waits for Save", async () => {
    const { server, synced, view } = await asked();
    server.put("a", ["s1", "s2"]);
    await synced.refresh();
    await synced.idle();
    assert.equal(view().status, "dirty");
    assert.deepEqual(view().data.items, ["s1", "s2", "g"]);
    assert.deepEqual(server.rows.get("a")?.items, ["s1", "s2"]);
    await synced.commit(view().data);
    await synced.idle();
    assert.deepEqual(server.rows.get("a")?.items, ["s1", "s2", "g"]);
    synced.dispose();
  });
});

describe("a deleted account", () => {
  it("leaves its copy with the guest and nothing under its own name", async () => {
    const { synced, signIn, server, storage, view } = setup();
    server.put("a", ["x", "y"]);
    signIn("a");
    await synced.idle();
    server.rows.delete("a");
    server.session = null;

    assert.equal(await synced.releaseToGuest("a"), true);

    // The page is right before the session update arrives, and after it.
    for (let i = 0; i < 2; i++) {
      assert.equal(view().account, null);
      assert.equal(view().status, "local");
      assert.deepEqual(view().data.items, ["x", "y"]);
      synced.setAccount(null);
    }
    assert.equal(storage.read("lk:t:a"), null);
  });

  it("does not come back from a save that was still queued", async () => {
    const { synced, signIn, server, storage, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    const release = server.hold();
    const saving = synced.commit(doc("x", "late"), { attach: { inv: 1 } });
    const released = synced.releaseToGuest("a");
    server.rows.delete("a");
    server.session = null;
    release();
    await saving;
    assert.equal(await released, true);
    await synced.idle();

    assert.equal(server.rows.has("a"), false);
    assert.equal(storage.read("lk:t:a"), null);
    assert.deepEqual(view().data.items, ["x", "late"]);
  });

  it("uploads to a new account on the next sign-in, guest edits included", async () => {
    const { synced, signIn, server } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    server.rows.delete("a");
    await synced.releaseToGuest("a");
    signIn(null);
    await synced.commit(doc("x", "guest"));
    signIn("b");
    await synced.idle();
    assert.deepEqual(server.rows.get("b")?.items, ["x", "guest"]);
    assert.equal(server.rows.has("a"), false);
  });

  it("shows the guest copy in another tab of the same browser", async () => {
    const storage = memorySlotStorage();
    const { server, transport } = fakeServer();
    server.put("a", ["x"]);
    server.session = "a";
    const here = createSyncedDoc(makeSpec(), { storage, transport });
    const there = createSyncedDoc(makeSpec(), { storage, transport });
    here.setAccount("a");
    there.setAccount("a");
    await here.idle();
    await there.idle();
    server.rows.delete("a");
    server.session = null;
    await here.releaseToGuest("a");
    // Returning to the other tab re-reads before its session update lands.
    await there.refresh();
    there.setAccount(null);
    assert.deepEqual(get(there.view).data.items, ["x"]);
    assert.equal(storage.read("lk:t:a"), null);
  });

  it("keeps a guest copy that differs: merged, or asked about", async () => {
    for (const ask of [false, true]) {
      const { synced, signIn, server, view } = setup({ ask });
      server.put("a", ["x"]);
      signIn("a");
      await synced.idle();
      signIn(null);
      await synced.commit(doc("g"));
      await synced.releaseToGuest("a");
      if (ask) {
        assert.equal(view().status, "ask");
        assert.deepEqual(view().data.items, ["x"]);
        assert.deepEqual(view().remote?.items, ["g"]);
      } else {
        assert.deepEqual([...view().data.items].sort(), ["g", "x"]);
      }
    }
  });

  it("keeps the account's slot when the guest slot can't be stored", async () => {
    const { synced, signIn, server, storage, view } = setup();
    server.put("a", ["x"]);
    signIn("a");
    await synced.idle();
    storage.failWrites = true;
    assert.equal(await synced.releaseToGuest("a"), false);
    assert.notEqual(storage.read("lk:t:a"), null);
    signIn(null);
    assert.deepEqual(view().data.items, ["x"]);
    assert.equal(view().error, GUEST_STORAGE_ERROR);
  });
});
