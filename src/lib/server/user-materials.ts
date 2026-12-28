/**
 * `user_materials` (ADR-0044): how many of each planner material a user owns.
 *
 * It uses the direct pool, so "only if nothing newer is saved" is one
 * statement. No `$env` imports: the route passes the real pool, tests their own.
 */
import { error } from "@sveltejs/kit";
import type {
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

type Row = { materials: OwnedMaterials; updated_at: Date };

/** One statement. Its error is logged by code only: the rest repeats the row. */
async function rows(
  pool: MaterialsPool,
  sql: string,
  values: unknown[],
): Promise<SavedMaterials | null> {
  try {
    const result = await inTransaction(pool, (client) =>
      client.query(sql, values),
    );
    const row = result.rows[0] as Row | undefined;
    if (!row) return null;
    return {
      materials: row.materials,
      updatedAt: row.updated_at.toISOString(),
    };
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    console.error("[materials] database error:", String(code ?? "unknown"));
    throw error(500, "Internal server error");
  }
}

export function loadMaterials(
  pool: MaterialsPool,
  userId: string,
): Promise<SavedMaterials | null> {
  return rows(
    pool,
    `SELECT materials, updated_at FROM public.user_materials WHERE user_id = $1`,
    [userId],
  );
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
  await rows(
    pool,
    `INSERT INTO public.user_materials AS saved (user_id, materials, updated_at)
     VALUES ($1, $2::jsonb, $3::timestamptz)
     ON CONFLICT (user_id) DO UPDATE
       SET materials = excluded.materials, updated_at = excluded.updated_at
       WHERE saved.updated_at < excluded.updated_at`,
    [userId, JSON.stringify(materials), rev],
  );
}

/** Delete the amounts and return them, so the player can undo it. */
export function removeMaterials(
  pool: MaterialsPool,
  userId: string,
): Promise<SavedMaterials | null> {
  return rows(
    pool,
    `DELETE FROM public.user_materials WHERE user_id = $1
     RETURNING materials, updated_at`,
    [userId],
  );
}

/**
 * Undo a removal, with the old date. Amounts saved since then stay. Returns
 * what is saved now.
 */
export async function restoreMaterials(
  pool: MaterialsPool,
  userId: string,
  { materials, updatedAt }: SavedMaterials,
): Promise<SavedMaterials | null> {
  await rows(
    pool,
    `INSERT INTO public.user_materials (user_id, materials, updated_at)
     VALUES ($1, $2::jsonb, LEAST($3::timestamptz, now()))
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, JSON.stringify(materials), updatedAt],
  );
  return loadMaterials(pool, userId);
}
