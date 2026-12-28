/**
 * `user_materials` (ADR-0044): how many of each planner material a user owns.
 *
 * It uses the direct pool, so "only if nothing newer is saved" is one
 * statement. No `$env` imports: the route passes the real pool, tests their own.
 */
import { error } from "@sveltejs/kit";
import type {
  MaterialsState,
  OwnedMaterials,
  SavedMaterials,
} from "#lib/planner/saved-materials.js";
import { inTransaction } from "#lib/server/transaction.js";

/** The parts of a `pg` pool this needs. */
export type MaterialsPool = {
  connect(): Promise<{
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
    release(err?: Error): void;
  }>;
};

type Row = { materials: OwnedMaterials | null; ms: number };

/** The date as clients know it. The database rounds, so both sides agree. */
const MS = "floor(extract(epoch FROM updated_at) * 1000)::float8";

/** One statement, and its first row. Its error is logged by code only: the rest repeats the row. */
async function firstRow(
  pool: MaterialsPool,
  sql: string,
  values: unknown[],
): Promise<Row | undefined> {
  try {
    const result = await inTransaction(pool, (client) =>
      client.query(sql, values),
    );
    return result.rows[0] as Row | undefined;
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    console.error("[materials] database error:", String(code ?? "unknown"));
    throw error(500, "Internal server error");
  }
}

export async function loadMaterials(
  pool: MaterialsPool,
  userId: string,
): Promise<MaterialsState> {
  const row = await firstRow(
    pool,
    `SELECT materials, ${MS} AS ms FROM public.user_materials WHERE user_id = $1`,
    [userId],
  );
  if (!row) return { saved: null, removedAt: null };
  const { materials } = row;
  const updatedAt = new Date(row.ms).toISOString();
  return materials
    ? { saved: { materials, updatedAt }, removedAt: null }
    : { saved: null, removedAt: updatedAt };
}

/**
 * Replace the amounts with those that came with the roster saved at `rev`.
 * Amounts from a later save stay.
 */
export async function saveMaterials(
  pool: MaterialsPool,
  userId: string,
  materials: OwnedMaterials,
  rev: string,
): Promise<void> {
  await firstRow(
    pool,
    `INSERT INTO public.user_materials AS saved (user_id, materials, updated_at)
     VALUES ($1, $2::jsonb, $3::timestamptz)
     ON CONFLICT (user_id) DO UPDATE
       SET materials = excluded.materials, updated_at = excluded.updated_at
       WHERE saved.updated_at < excluded.updated_at`,
    [userId, JSON.stringify(materials), rev],
  );
}

/**
 * Replace the amounts with those the companion app sent at `arrivedAt`.
 * Amounts from a later save stay. The same amounts only refresh the date, at
 * most once an hour.
 */
export async function saveSyncedMaterials(
  pool: MaterialsPool,
  userId: string,
  materials: OwnedMaterials,
  arrivedAt: string,
): Promise<void> {
  await firstRow(
    pool,
    `INSERT INTO public.user_materials AS saved (user_id, materials, updated_at)
     VALUES ($1, $2::jsonb, $3::timestamptz)
     ON CONFLICT (user_id) DO UPDATE
       SET materials = excluded.materials, updated_at = excluded.updated_at
       WHERE saved.updated_at < excluded.updated_at
         AND (saved.materials IS DISTINCT FROM excluded.materials
           OR saved.updated_at <= excluded.updated_at - interval '1 hour')`,
    [userId, JSON.stringify(materials), arrivedAt],
  );
}

/**
 * Remove the amounts dated `updatedAt`, but keep that date. Newer ones stay.
 * Returns what is saved now.
 */
export async function removeMaterials(
  pool: MaterialsPool,
  userId: string,
  updatedAt: string,
): Promise<MaterialsState> {
  await firstRow(
    pool,
    `UPDATE public.user_materials SET materials = NULL
     WHERE user_id = $1
       AND ${MS} = $2`,
    [userId, Date.parse(updatedAt)],
  );
  return loadMaterials(pool, userId);
}

/** Undo a removal, unless other amounts were saved since. */
export async function restoreMaterials(
  pool: MaterialsPool,
  userId: string,
  { materials, updatedAt }: SavedMaterials,
): Promise<MaterialsState> {
  await firstRow(
    pool,
    `UPDATE public.user_materials SET materials = $2::jsonb
     WHERE user_id = $1
       AND ${MS} = $3`,
    [userId, JSON.stringify(materials), Date.parse(updatedAt)],
  );
  return loadMaterials(pool, userId);
}
