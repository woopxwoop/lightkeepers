import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import { pullPieces } from "../../app/pulls.ts";
import {
  completeRanges,
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "../../pulls/pull-history.ts";
import { WISH_BANNERS, type Pull, type PullBatch } from "../../pulls/pull.ts";
import { parseUigfText } from "../../pulls/uigf-import.ts";
import { prng } from "../../testing/prng.ts";
import { requirePullUpload, requireSyncedPulls } from "./pulls.ts";

const example = JSON.parse(
  readFileSync(
    new URL("../../../../docs/sync-pulls.example.json", import.meta.url),
    "utf8",
  ),
);
const uid = "600000001";
const banners = Object.values(WISH_BANNERS);

it("takes format 1 as documented and keeps adjacent IDs distinct", () => {
  const batch = requireSyncedPulls(example);
  assert.equal(batch.uid, uid);
  assert.deepEqual(
    batch.pulls.map((pull) => pull.id),
    ["1767323000000000001", "1767323000000000002"],
  );
  assert.deepEqual(upload(batch.pulls), batch);
});

function refuses(body: unknown) {
  assert.throws(
    () => requireSyncedPulls(body),
    (err) => isHttpError(err, 400),
  );
}

it("refuses a missing or different UID, a numeric or stand-in ID and extra fields", () => {
  const [first, last] = example.pulls;
  for (const change of [
    { uid: undefined },
    { uid: "600000002" },
    { uid: 600000001 },
    { id: 1767323000000000000 },
    { id: "176732304500000301" },
    { id: "1" },
    { account: "another" },
  ]) {
    refuses({ uid, pulls: [first, { ...last, ...change }] });
  }
  refuses({ ...example, account: "another" });
  refuses({ uid, pulls: [] });
  refuses({ uid: "bad", pulls: [{ ...first, uid: "bad" }] });
});

it("refuses a wish URL or key anywhere without repeating it in errors or logs", (t) => {
  const logs = (["log", "warn", "error", "info", "debug"] as const).map(
    (method) => t.mock.method(console, method, () => {}),
  );
  const [first, last] = example.pulls;
  for (const value of [
    "https://wish.example/getGachaLog?authkey=synthetic%2Bonly",
    "authkey=synthetic%2Bonly",
    "c3ludGhldGljLW9ubHk=",
  ]) {
    for (const target of [example, last]) {
      for (const field of [...Object.keys(target), "url", "authkey", value]) {
        const changed = { ...target, [field]: value };
        const body =
          target === example ? changed : { uid, pulls: [first, changed] };
        assert.throws(
          () => requireSyncedPulls(body),
          (err) =>
            isHttpError(err, 400) && !JSON.stringify(err.body).includes(value),
        );
      }
    }
  }
  for (const log of logs) assert.equal(log.mock.callCount(), 0);
});

function upload(pulls: Pull[]): PullBatch {
  return requireSyncedPulls({
    uid,
    pulls: pulls.map((pull) => ({ ...pull, uid })),
  });
}

function save(history: PullHistory, batch: PullBatch) {
  const result = mergePulls(history, batch);
  assert.ok(result.ok);
  return result.history;
}

function file(pulls: Pull[], hasIds: boolean) {
  const list = pulls.map(({ id, banner, itemId, rank, time }, i) => ({
    id: hasIds ? id : String(i + 1),
    gacha_type: banner,
    item_id: itemId,
    rank_type: rank,
    time,
  }));
  const parsed = parseUigfText(
    JSON.stringify({
      info: { version: "v4.0" },
      hk4e: [{ uid, timezone: -5, list }],
    }),
  );
  assert.ok(parsed.ok);
  return requirePullUpload({ account: "user", ...parsed.accounts[0] });
}

// The original list is the oracle. Reordering or splitting it must keep every
// pull once, even with a file that covered only part of the same history.
it("keeps the same pulls and complete ranges across splits, retries and either import order", () => {
  for (let seed = 1; seed <= Number(process.env.FUZZ_RUNS ?? 100); seed++) {
    const rng = prng(seed);
    const pulls = Array.from({ length: 10 + rng.int(40) }, (_, i): Pull => ({
      id: String(1767323000000000001n + BigInt(i)),
      banner: banners[rng.int(banners.length)]!,
      itemId: String(11301 + rng.int(4)),
      rank: 3,
      time: "2026-01-02 03:04:" + String(Math.floor(i / 5)).padStart(2, "0"),
    }));
    const shuffle = <T>(items: T[]) =>
      items
        .map((item) => ({ item, key: rng.next() }))
        .sort((a, b) => a.key - b.key)
        .map(({ item }) => item);
    const pieces = shuffle(pullPieces(pulls, 1 + rng.int(10)));
    let history = emptyPullHistory(uid);
    const seen = new Set<string>();
    for (const piece of [...pieces, ...shuffle(pieces)]) {
      for (const pull of piece) seen.add(pull.id);
      history = save(history, upload(shuffle(piece)));
      assert.deepEqual(
        history.pulls,
        pulls.filter((pull) => seen.has(pull.id)),
        `seed ${seed}`,
      );
    }
    const whole = upload(shuffle(pulls));
    const once = save(emptyPullHistory(uid), whole);
    for (const banner of banners) {
      assert.deepEqual(
        completeRanges(history, banner),
        completeRanges(once, banner),
        `seed ${seed}`,
      );
    }
    const imported = file(
      pulls.slice(0, 1 + rng.int(pulls.length)),
      rng.int(2) === 0,
    );
    const fileFirst = save(save(emptyPullHistory(uid), imported), whole);
    assert.deepEqual(fileFirst.pulls, pulls, `seed ${seed}`);
    assert.deepEqual(save(once, imported), fileFirst, `seed ${seed}`);
    assert.deepEqual(save(fileFirst, whole), fileFirst, `seed ${seed}`);
    const mixed = pulls.map((pull) => ({ ...pull, uid }));
    mixed[rng.int(mixed.length)]!.uid = "600000002";
    refuses({ uid, pulls: mixed });
  }
});
