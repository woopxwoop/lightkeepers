/**
 * Sync keys (ADR-0028): one per user, for a companion app that uploads their
 * roster. The key is random and returned once; only its SHA-256 is stored.
 * A plain hash is enough because a 256-bit random key can't be guessed.
 *
 * No `$env` imports: `sync-key-auth.ts` binds it to `serverDb`, tests pass a
 * fake table.
 */

import { createHash, randomBytes } from "node:crypto";

const KEY_PREFIX = "lksync_";
/** 32 bytes in base64url is 43 characters. App keys are ADR-0037's. */
const BEARER = /^Bearer (lk(?:sync|app)_[\w-]{43})$/i;

export type SyncKeyInfo = { createdAt: string; lastUsedAt: string | null };

type Row = {
  user_id: string;
  created_at: string;
  last_used_at: string | null;
};
type Result<T> = PromiseLike<{ data: T; error: unknown }>;

/**
 * The PostgREST builder methods this module uses. `sync_keys` is not in the
 * generated types until the owner runs `pnpm update-types`.
 */
export type SyncKeyDb = {
  from(table: "sync_keys"): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): { maybeSingle(): Result<Partial<Row> | null> };
    };
    upsert(
      row: Record<string, unknown>,
      opts: { onConflict: string },
    ): Result<unknown>;
    update(row: Record<string, unknown>): {
      eq(
        column: string,
        value: string,
      ): { select(columns: string): Result<Partial<Row>[] | null> };
    };
    delete(): { eq(column: string, value: string): Result<unknown> };
  };
};

export function hashSyncKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** The sync key or app key in a request's `Authorization` header, or null. */
export function bearerSyncKey(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  return BEARER.exec(header)?.[1] ?? null;
}

export function syncKeyTable(db: SyncKeyDb, now: () => number = Date.now) {
  const timestamp = () => new Date(now()).toISOString();
  return {
    /** When the user's key was made and last used, or null without one. */
    async info(
      userId: string,
    ): Promise<{ data: SyncKeyInfo | null; error: unknown }> {
      const { data, error } = await db
        .from("sync_keys")
        .select("created_at, last_used_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data?.created_at) return { data: null, error };
      return {
        data: {
          createdAt: data.created_at,
          lastUsedAt: data.last_used_at ?? null,
        },
        error: null,
      };
    },

    /** Make a key, ending the user's previous one. The only time it is readable. */
    async create(
      userId: string,
    ): Promise<{ key: string; info: SyncKeyInfo; error: unknown }> {
      const key = KEY_PREFIX + randomBytes(32).toString("base64url");
      const createdAt = timestamp();
      const { error } = await db.from("sync_keys").upsert(
        {
          user_id: userId,
          key_hash: hashSyncKey(key),
          created_at: createdAt,
          last_used_at: null,
        },
        { onConflict: "user_id" },
      );
      return { key, info: { createdAt, lastUsedAt: null }, error };
    },

    async revoke(userId: string): Promise<{ error: unknown }> {
      const { error } = await db
        .from("sync_keys")
        .delete()
        .eq("user_id", userId);
      return { error };
    },

    /**
     * The user a key belongs to, or null. One statement finds the key and
     * stamps its use, so a key revoked a moment ago never matches.
     */
    async userFor(
      key: string,
    ): Promise<{ userId: string | null; error: unknown }> {
      const { data, error } = await db
        .from("sync_keys")
        .update({ last_used_at: timestamp() })
        .eq("key_hash", hashSyncKey(key))
        .select("user_id");
      return { userId: data?.[0]?.user_id ?? null, error };
    },
  };
}
