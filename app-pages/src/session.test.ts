import assert from "node:assert/strict";
import { test } from "node:test";
import { Newest, type State } from "./newest.ts";
import { random } from "./random.ts";
import { Session, type Source, type View } from "./session.ts";

type Saved = { key: number; uid: number | null; version: number };
type Ask = { settle: (ok: boolean) => void };

/** The app, the site and one page's data. Answers arrive when a test says so. */
function world(pickTime: () => boolean = () => false) {
  const session = new Session();
  const sites = new Map<number, Saved>();
  const asks: Ask[] = [];
  let versions = 0;
  let key = 0;
  const app = { connected: false, uid: null as number | null, status: "idle" };
  let roster: View["roster"] = null;

  const page = {
    state: { data: null, loading: false, failed: false } as State<Saved>,
  };
  const newest = new Newest<Saved>(
    () =>
      session.read(() => {
        // The site answers at once or at the end, for the key it was asked with.
        const [of, early] = [key, pickTime()];
        const then = { ...sites.get(of)! };
        return new Promise((yes, no) =>
          asks.push({
            settle: (ok) =>
              ok ? yes(early ? then : { ...sites.get(of)! }) : no(new Error()),
          }),
        );
      }),
    (state) => (page.state = state),
  );
  const source: Source = {
    get state() {
      return page.state;
    },
    visit: () => void newest.want(0),
    load: () => newest.load(),
    clear: () => newest.clear(),
  };
  const tell = () =>
    session.see({
      has_key: app.connected,
      uid: app.connected ? app.uid : null,
      roster: roster && { ...roster },
      status: { kind: app.status },
    });
  return {
    app,
    asks,
    page,
    uid: () => page.state.data?.uid,
    source,
    session,
    tell,
    site: () => sites.get(key),
    /** To another Lightkeepers account, with a roster from some game account. */
    connect(uid: number) {
      sites.set(++key, { key, uid, version: ++versions });
      Object.assign(app, { connected: true, uid: null, status: "idle" });
      roster = null;
      tell();
    },
    disconnect() {
      Object.assign(app, { connected: false, uid: null, status: "idle" });
      roster = null;
      tell();
    },
    login(uid: number | null) {
      roster = { uid, synced_at: null };
      app.status = uid !== null && uid === app.uid ? "uploading" : "ask";
      tell();
    },
    /** The app takes the account as the key's own before its roster is there. */
    confirm() {
      if (roster!.uid != null) app.uid = roster!.uid;
      app.status = "uploading";
      tell();
    },
    upload() {
      sites.set(key, { key, uid: roster!.uid!, version: ++versions });
    },
    uploaded(ok: boolean) {
      if (ok) {
        this.upload();
        roster!.synced_at = ++versions;
      }
      app.status = ok ? "done" : "failed";
      tell();
    },
  };
}
const settled = () => new Promise((done) => setImmediate(done));

test("shows only the current account's data, and the newest of it in the end", async () => {
  let shown = 0;
  let replaced = 0;
  for (let seed = 0; seed < 1500; seed++) {
    const pick = random(seed);
    const it = world(() => pick(2) > 0);
    for (let step = 0; step < 40; step++) {
      const { app } = it;
      if (!pick(4)) it.session.ahead(it.source);
      const what = pick(10);
      if (!app.connected) {
        if (what < 5) it.connect(1 + pick(3));
        else it.session.look(it.source);
      } else if (what === 0 && !pick(3)) it.disconnect();
      else if (what < 3 && app.status !== "uploading")
        it.login(pick(6) ? 1 + pick(3) : null);
      else if (what < 5 && app.status === "ask") it.confirm();
      else if (what < 6 && app.status === "uploading") it.uploaded(pick(4) > 0);
      else if (what < 6 && app.status === "failed") it.confirm();
      else if (what < 7) it.session.retry();
      else if (what < 8) it.session.look(it.source);
      else if (it.asks.length)
        it.asks.splice(pick(it.asks.length), 1)[0]!.settle(pick(4) > 0);
      await settled();

      const { data } = it.page.state;
      const at = `seed ${seed}, step ${step}`;
      if (!data) continue;
      shown++;
      assert.ok(app.connected, at);
      assert.equal(data.key, it.site()!.key, at);
      // No confirmed account: whatever is on the site is this player's. Nor is a roster without a UID.
      if (app.uid !== null && data.uid !== null) {
        assert.equal(data.uid, app.uid, at);
        replaced++;
      }
    }
    // Everything is uploaded, and the site answers in any order.
    if (!it.app.connected) continue;
    if (it.app.status !== "uploading") {
      it.login(1 + pick(3));
      if (it.app.status === "ask") it.confirm();
    }
    it.session.look(it.source);
    it.uploaded(true);
    while (it.asks.length) {
      it.asks.splice(pick(it.asks.length), 1)[0]!.settle(true);
      await settled();
    }
    assert.deepEqual(it.page.state.data, it.site(), `seed ${seed}, end`);
  }
  assert.ok(shown > 3000 && replaced > 1000, `${shown}, ${replaced}`);
});

/** Connected and uploaded for UID 1, with its data on the page. */
async function ready() {
  const it = world();
  it.connect(1);
  it.login(1);
  it.confirm();
  it.uploaded(true);
  it.session.look(it.source);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.page.state.data?.uid, 1);
  return it;
}

test("a return visit keeps the data while it reads, and after a failure", async () => {
  const it = await ready();
  const { data } = it.page.state;
  it.session.look(it.source);
  // Coming back again doesn't start over.
  it.session.look(it.source);
  assert.equal(it.asks.length, 1);
  assert.equal(it.page.state.data, data);
  it.asks.pop()!.settle(false);
  await settled();
  assert.deepEqual(it.page.state, { data, loading: false, failed: true });
  it.session.retry();
  it.asks.pop()!.settle(true);
  await settled();
  // The same answer is the same object, so nothing is drawn again.
  assert.equal(it.page.state.data, data);
  assert.equal(it.page.state.failed, false);
});

test("signing out forgets it, and a late answer can't bring it back", async () => {
  const it = await ready();
  it.session.look(it.source);
  it.disconnect();
  assert.equal(it.page.state.data, null);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.page.state.data, null);
  it.connect(2);
  assert.equal(it.page.state.data, null);
});

test("another game UID forgets it at once, and waits for its own roster", async () => {
  const it = await ready();
  it.session.look(it.source);
  it.login(2);
  const late = it.asks.splice(0);
  it.confirm();
  const forgotten = it.page.state;
  assert.equal(forgotten.data, null);
  for (const ask of late) ask.settle(true);
  // The site still has UID 1, so nothing may ask it.
  it.session.look(it.source);
  await settled();
  assert.equal(it.asks.length, 0);
  assert.equal(it.page.state.data, null);
  // Nor after the upload fails, however often the player tries.
  it.uploaded(false);
  it.session.look(it.source);
  it.session.retry();
  await settled();
  assert.deepEqual(it.page.state, { data: null, loading: false, failed: true });
  it.confirm();
  it.uploaded(true);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.uid(), 2);
});

test("a roster without a UID is another account too", async () => {
  const it = await ready();
  it.login(null);
  it.confirm();
  it.asks.splice(0);
  it.uploaded(true);
  assert.equal(it.page.state.data, null);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.uid(), null);
});

test("the app's own upload beats a read from before it", async () => {
  const it = await ready();
  it.session.look(it.source);
  const before = it.page.state.data!;
  it.login(1);
  const old = it.asks.splice(0);
  it.uploaded(true);
  assert.equal(it.page.state.data, before);
  it.asks.pop()!.settle(true);
  await settled();
  const { version } = it.page.state.data!;
  assert.ok(version > before.version);
  for (const ask of old) ask.settle(true);
  await settled();
  assert.equal(it.page.state.data!.version, version);
});

test("reading ahead happens once, and a visit takes it over", async () => {
  const it = world();
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0, "no key");
  it.connect(1);
  it.session.ahead(it.source);
  it.session.ahead(it.source);
  it.session.look(it.source);
  assert.equal(it.asks.length, 1);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.uid(), 1);
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0);
});

test("a page that was opened already isn't read ahead", async () => {
  const it = await ready();
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0);
});

test("a visit that failed keeps its message until the player tries again", async () => {
  const it = world();
  it.connect(1);
  it.session.look(it.source);
  it.asks.pop()!.settle(false);
  await settled();
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0);
  assert.deepEqual(it.page.state, { data: null, loading: false, failed: true });
});

test("a failed read ahead stays quiet, and the visit reads again", async () => {
  const it = world();
  it.connect(1);
  it.session.ahead(it.source);
  it.asks.pop()!.settle(false);
  await settled();
  it.session.ahead(it.source);
  it.session.retry();
  assert.equal(it.asks.length, 0);
  it.session.look(it.source);
  assert.equal(it.asks.length, 1);
});

test("another game UID drops a read ahead, and it starts over once the roster is there", async () => {
  const it = world();
  it.connect(1);
  it.login(1);
  it.confirm();
  it.uploaded(true);
  it.session.ahead(it.source);
  const late = it.asks.splice(0);
  assert.equal(late.length, 1);
  it.login(2);
  it.confirm();
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0);
  for (const ask of late) ask.settle(true);
  await settled();
  assert.equal(it.uid(), undefined);
  it.uploaded(false);
  it.session.ahead(it.source);
  await settled();
  assert.equal(it.asks.length, 0);
  it.confirm();
  it.uploaded(true);
  it.session.ahead(it.source);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.uid(), 2);
});

test("an upload drops an unfinished read ahead, and keeps a finished one without reading again", async () => {
  const it = world();
  it.connect(1);
  it.login(1);
  it.confirm();
  it.uploaded(true);
  it.session.ahead(it.source);
  const old = it.asks.pop()!;
  it.login(1);
  it.uploaded(true);
  old.settle(true);
  await settled();
  assert.equal(it.uid(), undefined);
  it.session.ahead(it.source);
  it.asks.pop()!.settle(true);
  await settled();
  assert.equal(it.uid(), 1);
  it.login(1);
  it.uploaded(true);
  it.session.ahead(it.source);
  assert.equal(it.asks.length, 0);
  assert.equal(it.uid(), 1);
});
