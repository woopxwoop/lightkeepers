/**
 * Importing from the page. The rule: whatever happens between imports (the same
 * file again, a sign-in from another tab, lost requests and answers, refused
 * files), every user's history holds exactly the pulls sent for that user and
 * UID, and once a file is through, the counts are those of one whole upload.
 *
 * Files without IDs go the same way, and removing a UID takes only that one.
 *
 * The server here is the real body check and merge, in memory.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { isHttpError } from "@sveltejs/kit";
import { withMadeUpIds } from "../pulls/made-up-id.ts";
import { bannerPity } from "../pulls/pity.ts";
import {
  completeRanges,
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "../pulls/pull-history.ts";
import { WISH_BANNERS, type Pull, type PullBatch } from "../pulls/pull.ts";
import { MAX_UIGF_FILE_BYTES } from "../pulls/uigf-import.ts";
import {
  requirePullRemoval,
  requirePullUpload,
} from "../server/validation/pulls.ts";
import { requireMatchingAccount } from "../server/validation/roster.ts";
import { prng } from "../testing/prng.ts";
import {
  loadPullHistories,
  pullPieces,
  PULLS_PER_REQUEST,
  PullsError,
  removePullHistory,
  savePullBatches,
} from "./pulls.ts";

type Rng = ReturnType<typeof prng>;
const RUNS = Number(process.env.FUZZ_RUNS ?? 200);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);
const UIDS = ["600000001", "800000002"];
const BANNERS = Object.values(WISH_BANNERS);

function eachSeed(check: (rng: Rng) => Promise<void> | void) {
  return Promise.all(
    SEEDS.map(async (seed) => {
      try {
        await check(prng(seed));
      } catch (err) {
        throw new Error(`FUZZ_SEED=${seed}`, { cause: err });
      }
    }),
  );
}

/** IDs overlap between accounts, so a mix-up shows as a conflict or a wrong item. */
function history(rng: Rng, length: number): Pull[] {
  return Array.from({ length }, (_, i): Pull => {
    const rank = rng.int(5) === 0 ? 5 : 3;
    return {
      id: String(1_767_323_000_000_000_000n + BigInt(i)),
      banner: BANNERS[rng.int(BANNERS.length)],
      itemId: `11${rank}0${1 + rng.int(9)}`,
      rank,
      time: "2026-01-02 03:04:05",
    };
  });
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const keyed = items.map((item) => ({ item, key: rng.next() }));
  return keyed.sort((a, b) => a.key - b.key).map(({ item }) => item);
}

const once = (batch: PullBatch): PullHistory => {
  const result = mergePulls(emptyPullHistory(batch.uid), batch);
  assert.ok(result.ok);
  return result.history;
};

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** One server for every tab. `cookie` is who the browser is signed in as. */
class FakeServer {
  saved = new Map<string, Map<string, PullHistory>>();
  cookie = "a";
  /** Asked before each request and after each save. */
  trouble: () => "" | "lost" | "down" = () => "";

  handle = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const before = this.trouble();
    if (before === "lost") throw new TypeError("Failed to fetch");
    if (before === "down") return new Response("", { status: 503 });
    const mine = this.saved.get(this.cookie) ?? new Map();
    this.saved.set(this.cookie, mine);
    if (!init) {
      return Response.json({
        account: this.cookie,
        histories: [...mine.values()],
      });
    }
    try {
      if (init.method === "DELETE") {
        const body = requirePullRemoval(JSON.parse(String(init.body)));
        requireMatchingAccount(body.account, this.cookie);
        mine.delete(body.uid);
        return Response.json({ ok: true });
      }
      const body = requirePullUpload(JSON.parse(String(init.body)));
      requireMatchingAccount(body.account, this.cookie);
      const { uid, pulls } = body;
      const result = mergePulls(mine.get(uid) ?? emptyPullHistory(uid), {
        uid,
        pulls,
      });
      if (!result.ok) return new Response("", { status: 409 });
      mine.set(uid, result.history);
      if (this.trouble()) throw new TypeError("Failed to fetch");
      return Response.json({ ok: true, added: result.added });
    } catch (err) {
      if (isHttpError(err)) return new Response("", { status: err.status });
      throw err;
    }
  };
}

function start(): FakeServer {
  const server = new FakeServer();
  globalThis.fetch = server.handle as typeof fetch;
  return server;
}

describe("pullPieces", () => {
  it("adds up to one whole upload, exact counts included", async () => {
    await eachSeed((rng) => {
      const batch = { uid: UIDS[0], pulls: history(rng, 1 + rng.int(60)) };
      const whole = once(batch);
      let pieced = emptyPullHistory(batch.uid);
      const pieces = pullPieces(shuffle(rng, batch.pulls), 1 + rng.int(20));
      for (const pulls of pieces) {
        const result = mergePulls(pieced, { uid: batch.uid, pulls });
        assert.ok(result.ok);
        pieced = result.history;
      }
      assert.deepEqual(pieced.pulls, whole.pulls);
      for (const banner of BANNERS) {
        assert.deepEqual(
          completeRanges(pieced, banner),
          completeRanges(whole, banner),
        );
        assert.deepEqual(bannerPity(pieced, banner), bannerPity(whole, banner));
      }
    });
  });

  it("fits the server's body limit, for more pulls than a file can hold", () => {
    // The shortest record that can be read is over 80 bytes.
    const most = Math.ceil(MAX_UIGF_FILE_BYTES / 80);
    const pulls = Array.from({ length: most }, (_, i): Pull => ({
      id: String(1_767_323_000_000_000_000n + BigInt(i)),
      banner: BANNERS[i % 5],
      itemId: "100000999",
      rank: 5,
      time: "2026-01-02 03:04:05",
    }));
    const pieces = pullPieces(pulls);
    assert.equal(pieces.length, Math.ceil(most / PULLS_PER_REQUEST));
    for (const piece of pieces) {
      const body = JSON.stringify({
        account: "a",
        uid: "1800000001",
        pulls: piece,
      });
      assert.ok(body.length < 4_000_000, `${body.length} bytes`);
    }
  });
});

describe("importing", () => {
  it("never loses or mixes pulls", async () => {
    // One at a time: they share the global fetch.
    for (const seed of SEEDS) {
      const rng = prng(seed);
      const server = start();
      const full = new Map(
        ["a", "b"].flatMap((user) =>
          UIDS.map((uid) => [user + uid, history(rng, 30)] as const),
        ),
      );
      /** Everything a request could have saved, per user and UID. */
      const sent = new Map<string, Set<string>>();

      try {
        for (let step = 0; step < 8; step++) {
          const user = rng.int(2) ? "a" : "b";
          // Another tab may have signed in to someone else since.
          server.cookie = rng.int(4) ? user : user === "a" ? "b" : "a";
          server.trouble = () =>
            rng.int(6) ? "" : rng.int(2) ? "lost" : "down";
          const batches = shuffle(rng, UIDS).map((uid) => {
            const pulls = full.get(user + uid)!;
            const from = rng.int(20);
            return { uid, pulls: pulls.slice(from, from + 5 + rng.int(25)) };
          });
          const before = structuredClone(server.saved);
          const ok = await savePullBatches(user, batches).then(
            () => true,
            (err) => {
              assert.ok(err instanceof PullsError);
              return false;
            },
          );
          if (server.cookie !== user) {
            assert.equal(ok, false, "saved for the wrong sign-in");
            assert.deepEqual(server.saved.get(user), before.get(user));
            continue;
          }
          for (const { uid, pulls } of batches) {
            const ids = sent.get(user + uid) ?? new Set();
            pulls.forEach((pull) => ids.add(pull.id));
            sent.set(user + uid, ids);
            const saved = server.saved.get(user)?.get(uid)?.pulls ?? [];
            const known = new Set(saved.map((pull) => pull.id));
            if (ok) assert.ok(pulls.every((pull) => known.has(pull.id)));
            const old = before.get(user)?.get(uid)?.pulls ?? [];
            assert.ok(
              old.every((pull) => known.has(pull.id)),
              "lost a pull",
            );
          }
        }

        // Whatever is saved came from that user's own files.
        for (const [user, mine] of server.saved) {
          for (const [uid, { pulls }] of mine) {
            const own = new Map(full.get(user + uid)!.map((p) => [p.id, p]));
            for (const pull of pulls) {
              assert.ok(sent.get(user + uid)?.has(pull.id));
              assert.deepEqual(pull, own.get(pull.id));
            }
          }
        }

        // The whole file, tried again until it is through, twice.
        server.trouble = () => "";
        for (const user of ["a", "b"]) {
          server.cookie = user;
          const batches = UIDS.map((uid) => ({
            uid,
            pulls: full.get(user + uid)!,
          }));
          await savePullBatches(user, batches);
          assert.equal(await savePullBatches(user, batches), 0);
          for (const saved of await loadPullHistories(user)) {
            const batch = batches.find(({ uid }) => uid === saved.uid)!;
            for (const banner of BANNERS) {
              assert.deepEqual(
                bannerPity(saved, banner),
                bannerPity(once(batch), banner),
              );
            }
          }
        }
      } catch (err) {
        throw new Error(`FUZZ_SEED=${seed}`, { cause: err });
      }
    }
  });

  it("saves nothing when any part of a big file conflicts", async () => {
    const server = start();
    const pulls = history(prng(1), PULLS_PER_REQUEST + 10);
    const last = pulls.at(-1)!;
    const wrong = { ...last, itemId: "11999" };
    const small = history(prng(2), 5);
    await savePullBatches("a", [{ uid: UIDS[1], pulls: [wrong] }]);
    const before = structuredClone(server.saved);
    // In the second request, for one account and for the second of two.
    for (const batches of [
      [{ uid: UIDS[1], pulls }],
      [
        { uid: UIDS[0], pulls: small },
        { uid: UIDS[1], pulls: [last] },
      ],
      // One account listed twice, and nothing of it saved yet.
      [
        { uid: UIDS[0], pulls: [last] },
        { uid: UIDS[0], pulls: [wrong] },
      ],
    ]) {
      await assert.rejects(savePullBatches("a", batches), /don't match/);
      // Printing the difference would take most of a minute.
      assert.ok(isDeepStrictEqual(server.saved, before), "saved a part");
    }
  });

  it("calls an answer that breaks off a failed save", async () => {
    const [pull] = history(prng(1), 1);
    globalThis.fetch = async () => new Response('{"ok":tr');
    await assert.rejects(
      savePullBatches("a", [{ uid: UIDS[0], pulls: [pull] }]),
      /Could not save your pulls/,
    );
  });

  it("refuses another account's histories", async () => {
    const server = start();
    server.cookie = "b";
    await assert.rejects(loadPullHistories("a"), PullsError);
  });

  it("explains a conflict and changes nothing", async () => {
    const server = start();
    const [pull] = history(prng(1), 1);
    await savePullBatches("a", [{ uid: UIDS[0], pulls: [pull] }]);
    const before = structuredClone(server.saved);
    const other = { ...pull, itemId: "11999" };
    await assert.rejects(
      savePullBatches("a", [{ uid: UIDS[0], pulls: [other] }]),
      /don't match the ones already saved/,
    );
    assert.deepEqual(server.saved, before);
  });
});

describe("files without IDs", () => {
  /** Oldest first, a minute apart. */
  const dated = (rng: Rng, length: number) =>
    history(rng, length).map((pull, i) => ({
      ...pull,
      time: new Date(Date.UTC(2026, 0, 2) + i * 60_000)
        .toISOString()
        .slice(0, 19)
        .replace("T", " "),
    }));

  it("are sent in one piece", () => {
    const pulls = withMadeUpIds(dated(prng(1), PULLS_PER_REQUEST + 10));
    assert.deepEqual(pullPieces(pulls), [pulls]);
  });

  it("join what is saved, and another account's are refused", async () => {
    const server = start();
    const uid = UIDS[0];
    const pulls = dated(prng(3), 40);
    await savePullBatches("a", [{ uid, pulls: pulls.slice(20) }]);
    const file = [{ uid, pulls: withMadeUpIds(pulls) }];
    assert.equal(await savePullBatches("a", file), 20);
    assert.equal(await savePullBatches("a", file), 0);

    const before = structuredClone(server.saved);
    const wrong = withMadeUpIds(dated(prng(4), 40));
    await assert.rejects(
      savePullBatches("a", [{ uid, pulls: wrong }]),
      (err) => err instanceof PullsError && err.conflict,
    );
    assert.deepEqual(server.saved, before);
  });
});

describe("removePullHistory", () => {
  it("takes one game account of the signed-in user, or says it failed", async () => {
    const server = start();
    const batches = UIDS.map((uid, i) => ({ uid, pulls: history(prng(i), 9) }));
    await savePullBatches("a", batches);
    server.cookie = "b";
    await savePullBatches("b", batches);
    const before = structuredClone(server.saved);

    await assert.rejects(removePullHistory("a", UIDS[0]), /sign-in changed/);
    server.trouble = () => "down";
    await assert.rejects(removePullHistory("b", UIDS[0]), /Could not remove/);
    server.trouble = () => "lost";
    await assert.rejects(removePullHistory("b", UIDS[0]), /Could not remove/);
    assert.deepEqual(server.saved, before);

    server.trouble = () => "";
    await removePullHistory("b", UIDS[0]);
    assert.deepEqual([...server.saved.get("b")!.keys()], [UIDS[1]]);
    assert.deepEqual(server.saved.get("a"), before.get("a"));
  });
});
