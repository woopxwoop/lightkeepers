/**
 * The pull history rules on a real Postgres, with migration 0013 as it ships:
 *
 * - a user never reads or changes another user's pulls, and two UIDs never mix;
 * - importing twice, or many imports at once, loses and duplicates nothing;
 * - pulls without IDs (made-up-id.ts) are replaced by their real ones and end
 *   up as the merge in memory has them, refusals included;
 * - no save loses a pull; removing a UID or the account touches nothing else.
 *
 * The oracle is `mergePulls` in memory, one read at a time.
 *
 * Skipped without TEST_DATABASE_URL. In CI that is a failure, unless
 * `ci-database.mjs` found that the PR can't affect this test. The address must
 * be a server on this machine.
 * The test makes its own database there and drops it. Pulls are made up.
 *
 *   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres \
 *     pnpm exec tsx --test src/lib/server/pulls-store.db.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import { Pool } from "pg";
import {
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "../pulls/pull-history.ts";
import type { Pull, WishBanner } from "../pulls/pull.ts";
import { prng } from "../testing/prng.ts";
import { withMadeUpIds } from "../pulls/made-up-id.ts";
import { deleteAccountRows } from "./account-deletion.ts";
import { loadPulls, removePulls, savePulls } from "./pulls-store.ts";

const SERVER = process.env.TEST_DATABASE_URL;
const RUNS = Number(process.env.FUZZ_RUNS ?? 25);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);
const MIGRATION = path.resolve(
  import.meta.dirname,
  "../../../migrations/0013_user_pulls.sql",
);
const UIDS = ["600000001", "600000002"];
const BANNERS: WishBanner[] = ["200", "301", "302"];

type Rng = ReturnType<typeof prng>;
type Save = { user: string; uid: string; pulls: Pull[] };

/** The same IDs for every account, so a missing filter shows up. */
function account(rng: Rng): Pull[] {
  return Array.from({ length: 30 }, (_, i): Pull => {
    const rank = rng.int(6) === 0 ? 5 : 3;
    return {
      id: String(1_700_000_000_000_000_000n + BigInt(i)),
      banner: BANNERS[rng.int(3)],
      itemId: `11${rank}0${1 + rng.int(9)}`,
      rank,
      time: `2026-01-02 03:04:${String(i).padStart(2, "0")}`,
    };
  });
}

/** Overlapping reads, some with holes, blank items or times off by hours. */
function reads(rng: Rng, full: Pull[]): Pull[][] {
  return Array.from({ length: 4 }, () => {
    const from = rng.int(full.length);
    const read = full.slice(from, from + 2 + rng.int(full.length));
    const kept = read.filter(() => rng.int(12) > 0);
    return (kept.length > 0 ? kept : read).map((pull) => ({
      ...pull,
      itemId: rng.int(4) ? pull.itemId : "",
      time: rng.int(4) ? pull.time : pull.time.replace(" 03:", " 11:"),
    }));
  });
}

/** Single and ten-pulls, each in one second, with items that repeat. */
function wishes(rng: Rng): Pull[] {
  return Array.from({ length: 12 }, (_, wish) => {
    const banner = BANNERS[rng.int(3)]!;
    const time = `2026-01-02 03:${String(wish).padStart(2, "0")}:05`;
    const second = Date.parse(`${time.replace(" ", "T")}Z`) / 1000;
    return Array.from({ length: rng.int(2) ? 10 : 1 }, (_, i): Pull => {
      const rank = rng.int(8) === 0 ? 5 : 3;
      const id = String(BigInt(second) * 1_000_000_000n + BigInt(i));
      return { id, banner, itemId: `1${rank}00${rng.int(3)}`, rank, time };
    });
  }).flat();
}

/** Part of `full`, half of the time from a file without IDs. `cut` inside a ten-pull. */
function wishFile(rng: Rng, full: Pull[], cut = false): Pull[] {
  if (cut) {
    const start = rng.int(full.length);
    const part = full.slice(start, start + 1 + rng.int(full.length));
    return rng.int(2) ? withMadeUpIds(part) : part;
  }
  const times = [...new Set(full.map((pull) => pull.time))];
  const from = rng.int(times.length);
  const span = new Set(times.slice(from, from + 1 + rng.int(times.length)));
  const pulls = full.filter((pull) => span.has(pull.time));
  return rng.int(2) ? withMadeUpIds(pulls) : pulls;
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  const keyed = items.map((item) => ({ item, key: rng.next() }));
  return keyed.sort((a, b) => a.key - b.key).map(({ item }) => item);
}

/** What each user should have after `saves`, in any order. */
function expected(saves: Save[], user: string): PullHistory[] {
  return UIDS.flatMap((uid) => {
    let history = emptyPullHistory(uid);
    for (const save of saves) {
      if (save.user !== user || save.uid !== uid) continue;
      const result = mergePulls(history, save);
      assert.ok(result.ok);
      history = result.history;
    }
    return history.pulls.length > 0 ? [history] : [];
  });
}

const skip =
  process.env.SKIP_DATABASE_TEST === "1" || (!SERVER && !process.env.CI);

describe("pulls on a real database", { skip }, () => {
  const name = `pulls_test_${process.pid}`;
  let admin: Pool;
  let pool: Pool;
  /** One pool per server process, so saves meet at the database's lock. */
  let processes: Pool[];

  before(async () => {
    assert.ok(SERVER, "TEST_DATABASE_URL is not set");
    const url = new URL(SERVER);
    assert.ok(
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname),
      "TEST_DATABASE_URL must be a server on this machine",
    );
    admin = new Pool({ connectionString: url.href, max: 1 });
    await admin.query(`CREATE DATABASE ${name}`);
    url.pathname = `/${name}`;
    processes = Array.from(
      { length: 4 },
      () => new Pool({ connectionString: url.href, max: 4 }),
    );
    pool = processes[0]!;
    for (const role of ["anon", "authenticated", "service_role"]) {
      await pool.query(
        `DO $$ BEGIN CREATE ROLE ${role}; EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
      );
    }
    // Only what the migration and account deletion touch.
    await pool.query(`
      CREATE TABLE "user" (id text PRIMARY KEY);
      CREATE TABLE "session" ("userId" text);
      CREATE TABLE "account" ("userId" text);
    `);
    const deletion = readFileSync(
      path.join(import.meta.dirname, "account-deletion.ts"),
      "utf8",
    );
    for (const [, table] of deletion.matchAll(
      /DELETE FROM (\w+) WHERE user_id/g,
    )) {
      if (table!.startsWith("user_pull")) continue;
      await pool.query(`CREATE TABLE ${table} (user_id text)`);
    }
    // Supabase gives new tables to every role unless a migration says no.
    await pool.query(
      "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
    );
    await pool.query(readFileSync(MIGRATION, "utf8"));
  });

  after(async () => {
    await Promise.all((processes ?? []).map((p) => p.end()));
    await admin?.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin?.end();
  });

  async function users(seed: number): Promise<string[]> {
    const ids = [`a${seed}`, `b${seed}`];
    await pool.query(
      `INSERT INTO "user" SELECT unnest($1::text[]) ON CONFLICT DO NOTHING`,
      [ids],
    );
    return ids;
  }

  it("keeps every pull through repeated and simultaneous imports", async () => {
    for (const seed of SEEDS) {
      const rng = prng(seed);
      const [a, b] = await users(seed);
      const saves: Save[] = [a!, b!].flatMap((user) =>
        UIDS.flatMap((uid) =>
          reads(rng, account(rng)).map((pulls) => ({ user, uid, pulls })),
        ),
      );
      const twice = shuffle(rng, [...saves, ...saves]);
      const results = await Promise.all(
        twice.map(({ user, ...batch }, i) =>
          savePulls(processes[i % 4]!, user, batch),
        ),
      );
      for (const user of [a!, b!]) {
        const want = expected(saves, user);
        assert.deepEqual(await loadPulls(pool, user), want, `seed ${seed}`);
        const added = twice.reduce(
          (sum, save, i) => sum + (save.user === user ? results[i]!.added : 0),
          0,
        );
        assert.equal(
          added,
          want.reduce((sum, history) => sum + history.pulls.length, 0),
        );
      }

      // One more import changes that UID of that user and nothing else.
      const older = { ...saves[0]!.pulls[0]!, id: "5" };
      const others = await loadPulls(pool, b!);
      const before = await loadPulls(pool, a!);
      await savePulls(pool, a!, { uid: UIDS[0]!, pulls: [older] });
      assert.deepEqual(await loadPulls(pool, b!), others);
      const now = await loadPulls(pool, a!);
      assert.deepEqual(now[1], before[1]);
      assert.deepEqual(now[0]!.pulls.slice(1), before[0]!.pulls);

      await deleteAccountRows(pool, a!);
      assert.deepEqual(await loadPulls(pool, a!), []);
      assert.deepEqual(await loadPulls(pool, b!), others);
      const left = await pool.query(
        `SELECT user_id FROM user_pulls WHERE user_id = $1
         UNION ALL SELECT user_id FROM user_pull_reads WHERE user_id = $1`,
        [a],
      );
      assert.equal(left.rows.length, 0);
    }
  });

  it("replaces made-up IDs, and removes one UID only", async () => {
    let refusals = 0;
    for (const seed of SEEDS) {
      const rng = prng(seed);
      const [a, b] = await users(5000 + seed);
      const [uid, otherUid] = UIDS as [string, string];
      const full = wishes(rng);
      const others = wishes(rng);
      await savePulls(pool, b!, { uid, pulls: full });
      await savePulls(pool, a!, { uid: otherUid, pulls: others });
      const kept = {
        b: await loadPulls(pool, b!),
        a: await loadPulls(pool, a!),
      };
      const ofUid = async () =>
        (await loadPulls(pool, a!)).find((history) => history.uid === uid);

      // One at a time, some of them another account's.
      let history = emptyPullHistory(uid);
      for (let i = 0; i < 6; i++) {
        const pulls = wishFile(
          rng,
          rng.int(5) ? full : others,
          rng.int(2) === 0,
        );
        const want = mergePulls(history, { uid, pulls });
        const save = savePulls(pool, a!, { uid, pulls });
        if (want.ok) {
          assert.equal((await save).added, want.added, `seed ${seed}`);
          history = want.history;
        } else {
          refusals++;
          await assert.rejects(save, (err) => isHttpError(err, 409));
        }
        assert.deepEqual(await ofUid(), history, `seed ${seed}`);
      }

      await removePulls(pool, a!, uid);
      assert.deepEqual(await loadPulls(pool, a!), kept.a);
      assert.deepEqual(await loadPulls(pool, b!), kept.b);

      // At once, from several processes. Then the whole history with IDs.
      const files = Array.from({ length: 6 }, () => wishFile(rng, full));
      await Promise.all(
        files.map((pulls, i) =>
          savePulls(processes[i % 4]!, a!, { uid, pulls }),
        ),
      );
      await savePulls(pool, a!, { uid, pulls: full });
      const once = mergePulls(emptyPullHistory(uid), { uid, pulls: full });
      assert.ok(once.ok);
      assert.deepEqual((await ofUid())!.pulls, once.history.pulls);
      assert.deepEqual(await loadPulls(pool, b!), kept.b);
    }
    assert.ok(refusals > 0, "no import was refused");
  });

  it("saves nothing of an import that disagrees", async () => {
    const [a] = await users(0);
    const [first, second] = account(prng(1));
    await savePulls(pool, a!, { uid: UIDS[0]!, pulls: [first!] });
    const before = await loadPulls(pool, a!);
    const wrong = { ...first!, banner: "500" as const };
    await assert.rejects(
      savePulls(pool, a!, { uid: UIDS[0]!, pulls: [second!, wrong] }),
      (err) => isHttpError(err, 409),
    );
    assert.deepEqual(await loadPulls(pool, a!), before);
  });

  it("lets an account be deleted while imports run", async () => {
    for (let i = 0; i < 40; i++) {
      const [a] = await users(1000 + i);
      const full = account(prng(i + 1));
      const [uid, otherUid] = UIDS;
      // Saved pulls and reads, so both sides have rows to change and delete.
      await savePulls(pool, a!, { uid: uid!, pulls: full.slice(0, 15) });
      const imports = [
        { uid: uid!, pulls: full.map((pull) => ({ ...pull, itemId: "" })) },
        { uid: uid!, pulls: full.slice(5) },
        { uid: otherUid!, pulls: full },
      ].map((batch, p) => savePulls(processes[p]!, a!, batch));
      const deletion = deleteAccountRows(pool, a!);
      await Promise.allSettled(imports);
      await deletion;
      assert.deepEqual(await loadPulls(pool, a!), []);
    }
  });

  it("gives no PostgREST role any rights", async () => {
    const { rows } = await pool.query(
      `SELECT grantee, table_name, privilege_type
       FROM information_schema.role_table_grants
       WHERE table_name IN ('user_pulls', 'user_pull_reads')
         AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')`,
    );
    assert.deepEqual(rows, []);
    const rls = await pool.query(
      `SELECT count(*)::int AS on FROM pg_class
       WHERE relname IN ('user_pulls', 'user_pull_reads') AND relrowsecurity`,
    );
    assert.equal(rls.rows[0].on, 2);
  });
});
