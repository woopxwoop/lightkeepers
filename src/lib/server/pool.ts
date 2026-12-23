/**
 * The direct Postgres pool: Better Auth, and writes that need a transaction.
 * Everything else goes through `serverDb`.
 */
import { DATABASE_URL } from "$app/env/private";
import { Pool } from "pg";

let pool: Pool | undefined;

/** Lazy so `vite build` does not need private secrets in the image. */
export function getPool(): Pool {
  if (pool) return pool;
  if (!DATABASE_URL) throw new Error("Missing required env: DATABASE_URL");
  pool = new Pool({
    connectionString: DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
  pool.on("error", (err) => {
    console.error("[db] idle pg client error:", err);
  });
  return pool;
}
