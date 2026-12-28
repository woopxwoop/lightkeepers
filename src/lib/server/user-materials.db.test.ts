/**
 * Owned amounts on a real Postgres, with migration 0015 as it ships:
 *
 * - what is saved is always the newest of the saves since the last removal,
 *   whatever order they finish in;
 * - Undo puts back exactly what was removed, and never over newer amounts;
 * - nothing a user does touches another user's amounts;
 * - deleting the account removes them, also while saves run.
 *
 * The oracle is a plain Map, one step at a time. Needs a database: see
 * `testing/test-database.ts`. Amounts are made up.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import type { SavedMaterials } from "../planner/saved-materials.ts";
import { prng } from "../testing/prng.ts";
import {
  createTestDatabase,
  skipDatabaseTest,
  type TestDatabase,
} from "../testing/test-database.ts";
import { deleteAccountRows } from "./account-deletion.ts";
import {
  loadMaterials,
  removeMaterials,
  restoreMaterials,
  saveMaterials,
} from "./user-materials.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 40);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);
const START = Date.parse("2026-01-01T00:00:00Z");

const at = (n: number) => new Date(START + n).toISOString();
/** Amounts no other save has. */
const amounts = (n: number) => ({ "202": n, "104301": n % 7, "101201": 0 });

describe(
  "owned materials on a real database",
  {
    skip: skipDatabaseTest,
  },
  () => {
    let database: TestDatabase;
    let pool: Pool;

    before(async () => {
      database = await createTestDatabase(
        "materials_test",
        "0015_user_materials.sql",
      );
      pool = database.processes[0]!;
    });
    after(() => database?.drop());

    async function users(seed: string): Promise<[string, string]> {
      const ids: [string, string] = [`a${seed}`, `b${seed}`];
      await pool.query(`INSERT INTO "user" SELECT unnest($1::text[])`, [ids]);
      return ids;
    }

    it("keeps the newest save, and undoes only what was removed", async () => {
      for (const seed of SEEDS) {
        const rng = prng(seed);
        const ids = await users(`s${seed}`);
        const model = new Map<string, SavedMaterials>();
        const removed = new Map<string, SavedMaterials>();
        let undone = 0;
        for (let step = 1; step <= 40; step++) {
          const user = ids[rng.int(2)]!;
          const roll = rng.int(10);
          const saved = model.get(user) ?? null;
          if (roll < 5) {
            // Now and then a save that is older than what is stored.
            const late = rng.int(3) === 0 ? rng.int(200) : 0;
            const n = 1000 + step * 10 - late;
            await saveMaterials(pool, user, amounts(n), at(n));
            if (!saved || saved.updatedAt < at(n))
              model.set(user, { materials: amounts(n), updatedAt: at(n) });
          } else if (roll < 8) {
            assert.deepEqual(await removeMaterials(pool, user), saved);
            if (saved) removed.set(user, saved);
            model.delete(user);
          } else if (removed.has(user)) {
            const undo = removed.get(user)!;
            const now = await restoreMaterials(pool, user, undo);
            assert.deepEqual(now, saved ?? undo, `seed ${seed}`);
            if (!saved) undone++;
            model.set(user, now!);
          }
          for (const id of ids)
            assert.deepEqual(
              await loadMaterials(pool, id),
              model.get(id) ?? null,
              `seed ${seed} step ${step}`,
            );
        }
        if (seed === SEEDS[0]) assert.ok(undone > 0 || SEEDS.length === 1);
      }
    });

    it("ends on the newest of many saves at once", async () => {
      for (const seed of SEEDS) {
        const rng = prng(seed);
        const [a] = await users(`p${seed}`);
        const order = Array.from({ length: 12 }, (_, i) => i + 1)
          .map((n) => ({ n, key: rng.next() }))
          .sort((x, y) => x.key - y.key);
        await Promise.all(
          order.map(({ n }, i) =>
            saveMaterials(database.processes[i % 4]!, a, amounts(n), at(n)),
          ),
        );
        assert.deepEqual(await loadMaterials(pool, a), {
          materials: amounts(12),
          updatedAt: at(12),
        });
      }
    });

    it("never gives undone amounts a date in the future", async () => {
      const [a] = await users("future");
      const updatedAt = new Date(Date.now() + 86_400_000).toISOString();
      const saved = await restoreMaterials(pool, a, {
        materials: amounts(1),
        updatedAt,
      });
      assert.ok(Date.parse(saved!.updatedAt) <= Date.now() + 60_000);
    });

    it("goes with the account, also while saves run", async () => {
      for (let i = 0; i < 20; i++) {
        const [a, b] = await users(`d${i}`);
        await saveMaterials(pool, a, amounts(1), at(1));
        await saveMaterials(pool, b, amounts(2), at(2));
        const saves = [3, 4, 5].map((n, p) =>
          saveMaterials(database.processes[p + 1]!, a, amounts(n), at(n)),
        );
        await Promise.all([
          deleteAccountRows(pool, a),
          Promise.allSettled(saves),
        ]);
        assert.equal(await loadMaterials(pool, a), null);
        assert.deepEqual((await loadMaterials(pool, b))?.materials, amounts(2));
      }
    });

    it("is closed to every PostgREST role", async () => {
      for (const role of ["anon", "authenticated", "service_role"]) {
        const { rows } = await pool.query(
          `SELECT has_table_privilege($1, 'public.user_materials', p) AS ok
         FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) p`,
          [role],
        );
        assert.deepEqual(
          rows.map((row: { ok: boolean }) => row.ok),
          [false, false, false, false],
          role,
        );
      }
      const { rows } = await pool.query(
        `SELECT relrowsecurity AS on FROM pg_class
       WHERE oid = 'public.user_materials'::regclass`,
      );
      assert.deepEqual(rows, [{ on: true }]);
    });
  },
);
