import assert from "node:assert/strict";
import { test } from "node:test";
import { keep, Newest, type State } from "./newest.ts";
import { random } from "./random.ts";

test("only the newest answer of the current account shows, in any order", async () => {
  type Ask = { account: number; at: number; settle: (ok: boolean) => void };
  let shows = 0;
  for (let seed = 0; seed < 2000; seed++) {
    const pick = random(seed);
    let account = 0;
    let asked = 0;
    let open: Ask[] = [];
    let state: State<{ account: number; at: number }> = { data: null, loading: false, failed: false };
    const newest = new Newest(
      () => {
        const [of, at] = [account, ++asked];
        return new Promise<{ account: number; at: number }>((yes, no) => {
          open.push({ account: of, at, settle: (ok) => (ok ? yes({ account: of, at }) : no()) });
        });
      },
      (next) => (state = next),
    );
    /** The newest question of this account, and what is known from its answers. */
    let newestAsk = 0;
    let known: number | null = null;
    let failed = false;
    for (let i = 0; i < 25; i++) {
      const what = pick(5);
      if (what === 0) {
        account++;
        newest.clear();
        [newestAsk, known, failed] = [0, null, false];
      } else if (what < 3) {
        void newest.load();
        newestAsk = asked;
      } else if (open.length) {
        const [ask] = open.splice(pick(open.length), 1);
        const ok = pick(3) > 0;
        ask!.settle(ok);
        if (ask!.at === newestAsk && ask!.account === account) {
          if (ok) known = ask!.at;
          failed = !ok;
          newestAsk = 0;
        }
      }
      await new Promise((done) => setImmediate(done));
      const at = `seed ${seed}, step ${i}`;
      assert.equal(state.data?.at ?? null, known, at);
      if (state.data) assert.equal(state.data.account, account, at);
      assert.equal(state.loading, newestAsk > 0, at);
      assert.equal(state.failed, failed, at);
      if (state.data) shows++;
    }
  }
  assert.ok(shows > 1000);
});

test("wants one read at a time, again after a failure, and not while it is fresh", async () => {
  let failures = 0;
  for (let seed = 0; seed < 300; seed++) {
    const pick = random(seed);
    const running: ((works: boolean) => void)[] = [];
    let reads = 0;
    const newest = new Newest(
      () => {
        reads++;
        return new Promise<number>((done, fail) => running.push((works) => (works ? done(1) : fail())));
      },
      // What an effect does: every change asks again. A read is running then.
      (state) => state.loading && void newest.want(100, now),
    );
    let now = 0;
    let fresh = -Infinity;
    for (let step = 0; step < 30; step++) {
      if (running.length && pick(2)) {
        const works = pick(3) > 0;
        if (!works) {
          failures++;
          fresh = -Infinity;
        }
        running.pop()!(works);
        await new Promise((done) => setImmediate(done));
      } else {
        now += pick(60);
        const due = !running.length && now - fresh >= 100;
        const before = reads;
        void newest.want(100, now);
        assert.equal(reads - before, due ? 1 : 0, `seed ${seed}, step ${step}`);
        if (due) fresh = now;
      }
    }
  }
  assert.ok(failures > 300);
});

test("keeps every equal part of an answer, and never changes what it says", () => {
  let kept = 0;
  for (let seed = 0; seed < 3000; seed++) {
    const pick = random(seed);
    const make = (deep: number): unknown => {
      const kind = deep ? pick(6) : pick(4);
      if (kind < 4) return [null, pick(3), pick(2) > 0, "a"][kind];
      if (kind === 4) return Object.fromEntries(["a", "b", "c"].slice(pick(3)).map((key) => [key, make(deep - 1)]));
      const ids = pick(2);
      return Array.from({ length: pick(5) }, () => (ids ? { id: pick(4), is: make(deep - 1) } : make(deep - 1)));
    };
    /** The same answer with a few things changed or moved. */
    const edit = (value: unknown): unknown => {
      if (!pick(12)) return make(2);
      if (Array.isArray(value)) {
        const rows = value.map(edit);
        if (rows.length && !pick(4)) rows.unshift(rows.pop());
        if (!pick(6)) rows.splice(pick(rows.length + 1), pick(2), make(1));
        return rows;
      }
      if (!value || typeof value !== "object") return value;
      return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, edit(part)]));
    };
    const old = make(4);
    const next = pick(3) ? edit(old) : structuredClone(old);
    const [wasOld, wasNext] = [JSON.stringify(old), structuredClone(next)];
    const same = JSON.stringify(next) === wasOld;
    const got = keep(old, next);
    assert.deepEqual(got, wasNext, `seed ${seed}`);
    assert.equal(JSON.stringify(old), wasOld, `seed ${seed}`);
    if (!same) continue;
    assert.equal(got, old, `seed ${seed}`);
    if (old && typeof old === "object") kept++;
  }
  assert.ok(kept > 300);

  const rows = [{ id: 1, name: "a" }, { id: 2, name: "b" }, { id: 3, name: "c" }];
  const moved = keep(rows, [{ id: 3, name: "c" }, { id: 1, name: "a" }, { id: 2, name: "new" }]);
  assert.equal(moved[0], rows[2]);
  assert.equal(moved[1], rows[0]);
  assert.deepEqual(moved[2], { id: 2, name: "new" });
});
