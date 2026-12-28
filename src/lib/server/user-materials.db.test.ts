/**
 * Owned amounts on a real Postgres, with migration 0015 as it ships:
 *
 * - what is saved is always the newest of the saves,
 *   whatever order they finish in;
 * - an app upload with the same amounts moves the date at most once an hour;
 * - removing and Undo change only the amounts with the date they name, so
 *   neither touches newer ones, and removed ones stay removed;
 * - nothing a user does touches another user's amounts;
 * - deleting the account removes them, also while saves run.
 *
 * The oracle is a plain Map, one step at a time. Needs a database: see
 * `testing/test-database.ts`. Amounts are made up.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Pool } from "pg";
import type {
  MaterialsState,
  SavedMaterials,
} from "../planner/saved-materials.ts";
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
  saveSyncedMaterials,
} from "./user-materials.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 40);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);
const START = Date.parse("2026-01-01T00:00:00Z");

const at = (n: number) => new Date(START + n).toISOString();
/** As a roster's revision has it: clients see no more than milliseconds. */
const rev = (n: number) => at(n).replace("Z", "789Z");
const NONE: MaterialsState = { saved: null, removedAt: null };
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
        const model = new Map<string, MaterialsState>();
        /** Amounts each user has seen: any may be removed or undone late. */
        const known = new Map<string, SavedMaterials[]>(
          ids.map((id) => [id, []]),
        );
        let undone = 0;
        for (let step = 1; step <= 40; step++) {
          const user = ids[rng.int(2)]!;
          const roll = rng.int(10);
          const now = model.get(user) ?? NONE;
          const date = now.saved?.updatedAt ?? now.removedAt ?? "";
          const seen = known.get(user)!;
          if (roll < 5 || !seen.length) {
            // Now and then a save that is older than what is stored.
            const late = rng.int(3) === 0 ? rng.int(200) : 0;
            const n = 1000 + step * 10 - late;
            await saveMaterials(pool, user, amounts(n), rev(n));
            const saved = { materials: amounts(n), updatedAt: at(n) };
            if (date < at(n)) {
              model.set(user, { saved, removedAt: null });
              seen.push(saved);
            }
          } else {
            const one =
              seen[rng.int(3) ? seen.length - 1 : rng.int(seen.length)]!;
            const { updatedAt } = one;
            const next =
              roll < 8
                ? { saved: null, removedAt: updatedAt }
                : { saved: one, removedAt: null };
            const work =
              roll < 8
                ? removeMaterials(pool, user, updatedAt)
                : restoreMaterials(pool, user, one);
            if (updatedAt === date) {
              if (roll >= 8 && !now.saved) undone++;
              model.set(user, next);
            }
            assert.deepEqual(
              await work,
              model.get(user),
              `seed ${seed} step ${step}`,
            );
          }
          for (const id of ids)
            assert.deepEqual(
              await loadMaterials(pool, id),
              model.get(id) ?? NONE,
              `seed ${seed} step ${step}`,
            );
        }
        if (seed === SEEDS[0]) assert.ok(undone > 0 || SEEDS.length === 1);
      }
    });

    it("takes app uploads beside imports, and dates unchanged ones hourly", async () => {
      const HOUR = 3_600_000;
      let kept = 0;
      let refreshed = 0;
      let returned = 0;
      for (const seed of SEEDS) {
        const rng = prng(seed);
        const [a, b] = await users(`u${seed}`);
        let now = NONE;
        let clock = 0;
        for (let step = 1; step <= 40; step++) {
          // Exactly an hour now and then, and sometimes a late arrival.
          clock += rng.int(4) === 0 ? HOUR : 1 + rng.int(HOUR);
          const when = rng.int(6) === 0 ? clock - rng.int(3 * HOUR) : clock;
          const time = Math.max(0, when);
          const materials = amounts(rng.int(2));
          const date = now.saved?.updatedAt ?? now.removedAt;
          const age =
            date === null ? Infinity : START + time - Date.parse(date);
          const saved = { materials, updatedAt: at(time) };
          const roll = rng.int(10);
          if (roll < 2 && now.saved) {
            await removeMaterials(pool, a, now.saved.updatedAt);
            now = { saved: null, removedAt: now.saved.updatedAt };
          } else if (roll < 4) {
            await saveMaterials(pool, a, materials, at(time));
            if (age > 0) now = { saved, removedAt: null };
          } else {
            await saveSyncedMaterials(pool, a, materials, at(time));
            const same = now.saved?.materials["202"] === materials["202"];
            if (age > 0 && same && age < HOUR) kept++;
            else if (age > 0) {
              if (same) refreshed++;
              if (now.removedAt) returned++;
              now = { saved, removedAt: null };
            }
          }
          assert.deepEqual(
            await loadMaterials(pool, a),
            now,
            `seed ${seed} step ${step}`,
          );
        }
        assert.deepEqual(await loadMaterials(pool, b), NONE);
      }
      if (SEEDS.length > 1) assert.ok(kept && refreshed && returned);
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
            (i % 2 ? saveMaterials : saveSyncedMaterials)(
              database.processes[i % 4]!,
              a,
              amounts(n),
              at(n),
            ),
          ),
        );
        assert.deepEqual(await loadMaterials(pool, a), {
          saved: { materials: amounts(12), updatedAt: at(12) },
          removedAt: null,
        });
      }
    });

    it("knows its own date again, whatever its fraction", async () => {
      const [a] = await users("fraction");
      for (let ms = 0; ms < 1000; ms += 7) {
        await saveMaterials(pool, a, amounts(ms), rev(ms));
        const { saved } = await loadMaterials(pool, a);
        assert.equal(saved!.updatedAt, at(ms));
        const { removedAt } = await removeMaterials(pool, a, at(ms));
        assert.equal(removedAt, at(ms));
      }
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
        assert.deepEqual(await loadMaterials(pool, a), NONE);
        assert.deepEqual(
          (await loadMaterials(pool, b)).saved?.materials,
          amounts(2),
        );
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
