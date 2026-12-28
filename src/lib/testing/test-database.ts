/**
 * A throwaway database on a real Postgres, for `*.db.test.ts`.
 *
 * Needs TEST_DATABASE_URL, a server on this machine. Without it the tests are
 * skipped, except in CI, where that is a failure unless `ci-database.mjs` found
 * that the PR can't affect them.
 *
 *   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/postgres \
 *     pnpm exec tsx --test "src/lib/server/*.db.test.ts"
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const SERVER = process.env.TEST_DATABASE_URL;
const ROOT = path.resolve(import.meta.dirname, "../../..");

export const skipDatabaseTest =
  process.env.SKIP_DATABASE_TEST === "1" || (!SERVER && !process.env.CI);

export type TestDatabase = {
  /** One pool per server process, so writes meet in the database. */
  processes: Pool[];
  drop(): Promise<void>;
};

/** A new database holding `migration`, and what it and account deletion need. */
export async function createTestDatabase(
  prefix: string,
  migration: string,
): Promise<TestDatabase> {
  assert.ok(SERVER, "TEST_DATABASE_URL is not set");
  const url = new URL(SERVER);
  assert.ok(
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname),
    "TEST_DATABASE_URL must be a server on this machine",
  );
  const name = `${prefix}_${process.pid}`;
  const admin = new Pool({ connectionString: url.href, max: 1 });
  await admin.query(`CREATE DATABASE ${name}`).catch(async (err) => {
    await admin.end();
    throw err;
  });
  url.pathname = `/${name}`;
  const processes = Array.from(
    { length: 4 },
    () => new Pool({ connectionString: url.href, max: 4 }),
  );
  const drop = async () => {
    await Promise.all(processes.map((p) => p.end()));
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  };
  try {
    await setUp(processes[0]!, migration);
  } catch (err) {
    // The caller gets nothing to drop.
    await drop();
    throw err;
  }
  return { processes, drop };
}

async function setUp(pool: Pool, migration: string): Promise<void> {
  const sql = readFileSync(path.join(ROOT, "migrations", migration), "utf8");
  for (const role of ["anon", "authenticated", "service_role"]) {
    // Two test files can create the same role at once.
    await pool.query(
      `DO $$ BEGIN CREATE ROLE ${role};
       EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
    );
  }
  await pool.query(`
    CREATE TABLE "user" (id text PRIMARY KEY);
    CREATE TABLE "session" ("userId" text);
    CREATE TABLE "account" ("userId" text);
  `);
  const deletion = readFileSync(
    path.join(ROOT, "src/lib/server/account-deletion.ts"),
    "utf8",
  );
  for (const [, table] of deletion.matchAll(
    /DELETE FROM (\w+) WHERE user_id/g,
  )) {
    if (sql.includes(`public.${table} (`)) continue;
    await pool.query(`CREATE TABLE ${table} (user_id text)`);
  }
  // Supabase gives new tables to every role unless a migration says no.
  await pool.query(
    "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role",
  );
  await pool.query(sql);
}
