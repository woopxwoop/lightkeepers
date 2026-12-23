/**
 * App keys (ADR-0037): one per computer running the companion app. The player
 * allows the app in the browser, which gives it a one-time code. The app trades
 * the code for a key, proving it is the one that asked with the secret behind
 * `challenge` (PKCE, S256). Only hashes of codes and keys are stored.
 *
 * No `$env` imports: `sync-key-auth.ts` binds it to `serverDb`, tests pass a
 * fake table.
 */

import { createHash, randomBytes } from "node:crypto";
import { error as refuse } from "@sveltejs/kit";
import type { ConnectedApp } from "#lib/app/app-connect.js";
import { bearerSyncKey } from "#lib/server/sync-keys.js";

export const APP_KEY_PREFIX = "lkapp_";
/** Long enough for a slow browser; the app trades it at once. */
export const CODE_LIFETIME_MS = 5 * 60_000;
export const MAX_APPS = 10;

/** 403 for a pasted sync key: it never gains what a connected app may do. */
export function refusePastedKey(request: Request): void {
  const key = bearerSyncKey(request);
  if (key && !key.startsWith(APP_KEY_PREFIX)) {
    throw refuse(403, "Connect the app to change goals.");
  }
}

type Row = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
};
type Result = PromiseLike<{ data: Partial<Row>[] | null; error: unknown }>;

/** A PostgREST query narrowed by any number of filters. */
type Filtered = Result & {
  eq(column: string, value: string): Filtered;
  gt(column: string, value: string): Filtered;
  is(column: string, value: null): Filtered;
  not(column: string, operator: "is", value: null): Filtered;
  select(columns: string): Filtered;
};

/**
 * The PostgREST builder methods this module uses. `app_keys` is not in the
 * generated types until the owner runs `pnpm update-types`.
 */
export type AppKeyDb = {
  from(table: "app_keys"): {
    select(columns: string): Filtered;
    insert(row: Record<string, unknown>): Result;
    update(row: Record<string, unknown>): Filtered;
    delete(): Filtered;
  };
};

const sha256 = (text: string) => createHash("sha256").update(text);
const hash = (secret: string) => sha256(secret).digest("hex");
const secret = () => randomBytes(32).toString("base64url");

/** The challenge a verifier answers. */
export const challengeOf = (verifier: string) =>
  sha256(verifier).digest("base64url");

export function appKeyTable(db: AppKeyDb, now: () => number = Date.now) {
  const timestamp = (offset = 0) => new Date(now() + offset).toISOString();
  const table = () => db.from("app_keys");
  /** The account's keys, without codes nobody has traded. */
  const keysOf = (userId: string) =>
    table()
      .select("id, name, created_at, last_used_at")
      .eq("user_id", userId)
      .not("key_hash", "is", null);

  return {
    /** The account's connected computers, oldest first. */
    async list(
      userId: string,
    ): Promise<{ apps: ConnectedApp[]; error: unknown }> {
      const { data, error } = await keysOf(userId);
      const apps = (data ?? []).map((row) => ({
        id: row.id!,
        name: row.name!,
        createdAt: row.created_at!,
        lastUsedAt: row.last_used_at ?? null,
      }));
      apps.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { apps, error };
    },

    /**
     * Allow an app: a code for it to trade, or `full` at `MAX_APPS`. Ends the
     * account's earlier codes, so abandoned ones don't pile up.
     */
    async allow(
      userId: string,
      name: string,
      challenge: string,
    ): Promise<{ code: string | null; full: boolean; error: unknown }> {
      const none = { code: null, full: false };
      const existing = await keysOf(userId);
      if (existing.error) return { ...none, error: existing.error };
      if ((existing.data ?? []).length >= MAX_APPS)
        return { ...none, full: true, error: null };

      const cleared = await table()
        .delete()
        .eq("user_id", userId)
        .is("key_hash", null);
      if (cleared.error) return { ...none, error: cleared.error };

      const code = secret();
      const { error } = await table().insert({
        user_id: userId,
        name,
        code_hash: hash(code),
        challenge,
        code_expires_at: timestamp(CODE_LIFETIME_MS),
      });
      return { code: error ? null : code, full: false, error };
    },

    /**
     * Trade a code for a key, or null when it is unknown, used, expired or
     * another app's. One statement finds the code and replaces it, so two
     * trades of one code can't both succeed.
     */
    async trade(
      code: string,
      verifier: string,
    ): Promise<{ key: string | null; error: unknown }> {
      const key = APP_KEY_PREFIX + secret();
      const { data, error } = await table()
        .update({
          key_hash: hash(key),
          code_hash: null,
          challenge: null,
          code_expires_at: null,
          created_at: timestamp(),
        })
        .eq("code_hash", hash(code))
        .eq("challenge", challengeOf(verifier))
        .gt("code_expires_at", timestamp())
        .select("id");
      return { key: data?.length ? key : null, error };
    },

    /** End one of the account's keys. */
    async revoke(userId: string, id: string): Promise<{ error: unknown }> {
      const { error } = await table()
        .delete()
        .eq("user_id", userId)
        .eq("id", id);
      return { error };
    },

    /** End the key itself, when the player disconnects in the app. */
    async revokeKey(key: string): Promise<{ error: unknown }> {
      const { error } = await table().delete().eq("key_hash", hash(key));
      return { error };
    },

    /** The user a key belongs to, or null. Stamps its use in one statement. */
    async userFor(
      key: string,
    ): Promise<{ userId: string | null; error: unknown }> {
      const { data, error } = await table()
        .update({ last_used_at: timestamp() })
        .eq("key_hash", hash(key))
        .select("user_id");
      return { userId: data?.[0]?.user_id ?? null, error };
    },
  };
}
