/**
 * Account deletion (Settings → Delete account). Better Auth's
 * `POST /delete-user` removes the user, sessions and linked providers; this
 * adds the app's own rows. `deleteAccountRows` removes both in one
 * transaction first, so a failure leaves the account and its data whole.
 * Better Auth's own deletes then find nothing left and just end the session.
 *
 * Better Auth itself requires a recent sign-in (`freshAge`, one day).
 *
 * No `$env` imports: `auth.ts` passes the real pool, tests pass a fake.
 */

import { APIError } from "better-auth/api";
import { CONFIRMED_ACCOUNT_HEADER } from "#lib/account-header.js";

/** The parts of a `pg` pool this needs. */
export type DeletionPool = {
  connect(): Promise<{
    query(text: string, values?: unknown[]): Promise<unknown>;
    /** Passing an error closes the connection instead of reusing it. */
    release(err?: Error): void;
  }>;
};

/** Every row that belongs to a user, children before the user they point at. */
const ACCOUNT_ROWS = [
  `DELETE FROM user_rosters WHERE user_id = $1`,
  `DELETE FROM user_calculator_goals WHERE user_id = $1`,
  `DELETE FROM user_achievements WHERE user_id = $1`,
  `DELETE FROM sync_keys WHERE user_id = $1`,
  `DELETE FROM user_battle_records WHERE user_id = $1`,
  `DELETE FROM battle_usage_opt_ins WHERE user_id = $1`,
  `DELETE FROM "session" WHERE "userId" = $1`,
  `DELETE FROM "account" WHERE "userId" = $1`,
  `DELETE FROM "user" WHERE id = $1`,
];

/** Delete the account and everything stored for it, or nothing at all. */
export async function deleteAccountRows(
  pool: DeletionPool,
  userId: string,
): Promise<void> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '20s'");
    for (const sql of ACCOUNT_ROWS) await client.query(sql, [userId]);
    await client.query("COMMIT");
  } catch (err) {
    console.error("[auth] account deletion rolled back:", err);
    // A connection that can't roll back must not go back to the pool with
    // the transaction still open; closing it rolls back on the server.
    await client.query("ROLLBACK").catch((rollbackError: unknown) => {
      broken =
        rollbackError instanceof Error
          ? rollbackError
          : new Error("rollback failed");
    });
    throw err;
  } finally {
    client.release(broken);
  }
}

/** The parts of Better Auth this needs. */
type UserLookup = {
  $context: Promise<{
    internalAdapter: { findUserById(id: string): Promise<unknown> };
  }>;
};

/** Whether no such account exists. Throws when the database can't say. */
export async function isAccountDeleted(
  auth: UserLookup,
  userId: string,
): Promise<boolean> {
  const { internalAdapter } = await auth.$context;
  return !(await internalAdapter.findUserById(userId));
}

export function accountDeletion(
  deleteAccountData: (userId: string) => Promise<void>,
) {
  return {
    enabled: true,
    beforeDelete: async (user: { id: string }, request?: Request) => {
      if (request?.headers.get(CONFIRMED_ACCOUNT_HEADER) !== user.id) {
        throw new APIError("CONFLICT", {
          code: "ACCOUNT_CHANGED",
          message: "Signed in to a different account.",
        });
      }
      await deleteAccountData(user.id);
    },
  };
}
