/**
 * Reads and writes `user_pulls` and `user_pull_reads` (ADR-0043), always for
 * one user. `mergePulls` decides what a save changes; this keeps saves one at
 * a time and stores the result.
 *
 * It uses the direct pool: a save needs a transaction, and PostgREST cuts long
 * histories off at its row limit.
 *
 * No `$env` imports: the route passes the real pool, tests their own.
 */
import { error, isHttpError } from "@sveltejs/kit";
import {
  emptyPullHistory,
  mergePulls,
  type PullHistory,
  type PullRead,
} from "#lib/pulls/pull-history.js";
import type { Pull, PullBatch } from "#lib/pulls/pull.js";
import { inTransaction } from "#lib/server/transaction.js";

/** The parts of a `pg` pool this needs. */
export type PullsPool = {
  connect(): Promise<{
    query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
    release(err?: Error): void;
  }>;
};
type Client = Awaited<ReturnType<PullsPool["connect"]>>;

/** Hold off other saves, and the account's deletion, until the transaction ends. */
export async function lockPulls(
  client: { query(text: string, values?: unknown[]): Promise<unknown> },
  userId: string,
): Promise<void> {
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('pulls:' || $1, 0))",
    [userId],
  );
}

/** Many times what anyone has pulled. Stops made-up pulls filling the table. */
export const MAX_SAVED_PULLS = 100_000;

type PullRow = Omit<Pull, "latestTime"> & {
  uid: string;
  latestTime: string | null;
};
type ReadRow = PullRead & { uid: string };

/**
 * A transaction whose database errors are logged by code only. The full error
 * repeats the row it failed on, UID and all.
 */
async function pullsTransaction<T>(
  pool: PullsPool,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  try {
    return await inTransaction(pool, work);
  } catch (err) {
    if (isHttpError(err)) throw err;
    const code = (err as { code?: unknown } | null)?.code;
    console.error("[pulls] database error:", String(code ?? "unknown"));
    throw error(500, "Internal server error");
  }
}

/** One UID's history, or all of the user's when `uid` is null. */
async function readHistories(
  client: Client,
  userId: string,
  uid: string | null,
): Promise<Map<string, PullHistory>> {
  // bigint and timestamp as text: a number would round the ID, and `pg` would
  // read the time in the server's own zone.
  const pulls = await client.query(
    `SELECT uid, id::text AS id, banner::text AS banner,
            coalesce(item_id::text, '') AS "itemId", rank,
            to_char(pulled_at, 'YYYY-MM-DD HH24:MI:SS') AS time,
            to_char(latest_pulled_at, 'YYYY-MM-DD HH24:MI:SS') AS "latestTime"
     FROM public.user_pulls
     WHERE user_id = $1 AND ($2::text IS NULL OR uid = $2)
     ORDER BY user_pulls.uid, user_pulls.id`,
    [userId, uid],
  );
  const reads = await client.query(
    `SELECT uid, banner::text AS banner, first_id::text AS first,
            last_id::text AS last, pulls AS count
     FROM public.user_pull_reads
     WHERE user_id = $1 AND ($2::text IS NULL OR uid = $2)
     ORDER BY user_pull_reads.uid, user_pull_reads.banner, first_id, last_id`,
    [userId, uid],
  );

  const found = new Map<string, { pulls: Pull[]; reads: PullRead[] }>();
  const of = (id: string) => {
    const history = found.get(id) ?? { pulls: [], reads: [] };
    found.set(id, history);
    return history;
  };
  for (const { uid: id, latestTime, ...pull } of pulls.rows as PullRow[]) {
    of(id).pulls.push(latestTime ? { ...pull, latestTime } : pull);
  }
  for (const { uid: id, ...read } of reads.rows as ReadRow[]) {
    of(id).reads.push(read);
  }
  return new Map(
    [...found].map(([id, history]) => [id, { uid: id, ...history }]),
  );
}

/** Every history the user has saved, one per UID. */
export async function loadPulls(
  pool: PullsPool,
  userId: string,
): Promise<PullHistory[]> {
  return pullsTransaction(pool, async (client) => {
    // Both tables as they were at one moment, even while a save runs.
    await client.query(
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY",
    );
    return [...(await readHistories(client, userId, null)).values()];
  });
}

/** The last save each user has running or waiting, for each pool. */
const saving = new WeakMap<PullsPool, Map<string, Promise<unknown>>>();

/**
 * Wait for the user's earlier saves before taking a connection. Waiting on the
 * database's lock instead would let one player's imports hold every connection
 * that sign-in needs too. The lock still covers the other server processes.
 */
async function afterEarlierSaves<T>(
  pool: PullsPool,
  userId: string,
  save: () => Promise<T>,
): Promise<T> {
  const users = saving.get(pool) ?? new Map<string, Promise<unknown>>();
  saving.set(pool, users);
  const result = (users.get(userId) ?? Promise.resolve()).then(save);
  const settled = result.catch(() => {});
  users.set(userId, settled);
  try {
    return await result;
  } finally {
    if (users.get(userId) === settled) users.delete(userId);
  }
}

function changedPulls(before: PullHistory, after: PullHistory): Pull[] {
  const saved = new Map(before.pulls.map((pull) => [pull.id, pull]));
  return after.pulls.filter((pull) => {
    const old = saved.get(pull.id);
    return (
      old?.itemId !== pull.itemId ||
      // A made-up ID can go to another pull.
      old.rank !== pull.rank ||
      old.time !== pull.time ||
      old.latestTime !== pull.latestTime
    );
  });
}

/** Remove everything saved for one of the user's game accounts. */
export async function removePulls(
  pool: PullsPool,
  userId: string,
  uid: string,
): Promise<void> {
  await afterEarlierSaves(pool, userId, () =>
    pullsTransaction(pool, async (client) => {
      await lockPulls(client, userId);
      for (const table of ["user_pull_reads", "user_pulls"]) {
        await client.query(
          `DELETE FROM public.${table} WHERE user_id = $1 AND uid = $2`,
          [userId, uid],
        );
      }
    }),
  );
}

/** Add a read to the user's saved pulls: all of it, or nothing when it disagrees with them. */
export async function savePulls(
  pool: PullsPool,
  userId: string,
  batch: PullBatch,
): Promise<{ added: number }> {
  return afterEarlierSaves(pool, userId, () =>
    savePullsNow(pool, userId, batch),
  );
}

async function savePullsNow(
  pool: PullsPool,
  userId: string,
  batch: PullBatch,
): Promise<{ added: number }> {
  const { uid } = batch;
  return pullsTransaction(pool, async (client) => {
    // One save per user at a time. Without it, two saves would each merge into
    // a history that lacks the other's pulls, and store reads that are wrong.
    await lockPulls(client, userId);
    const saved = await readHistories(client, userId, uid);
    const before = saved.get(uid) ?? emptyPullHistory(uid);
    const result = mergePulls(before, batch);
    if (!result.ok) {
      throw error(409, "These pulls don't match the ones already saved.");
    }
    const { history, added } = result;

    // Made-up IDs whose pulls now have their real one.
    const kept = new Set(history.pulls.map((pull) => pull.id));
    const replaced = before.pulls.filter((pull) => !kept.has(pull.id));
    if (replaced.length > 0) {
      await client.query(
        `DELETE FROM public.user_pulls
         WHERE user_id = $1 AND uid = $2 AND id = ANY($3::bigint[])`,
        [userId, uid, replaced.map((pull) => pull.id)],
      );
    }

    const pulls = changedPulls(before, history);
    if (pulls.length > 0) {
      await client.query(
        `INSERT INTO public.user_pulls
           (user_id, uid, id, banner, item_id, rank, pulled_at,
            latest_pulled_at)
         SELECT $1, $2, p.id, p.banner, nullif(p."itemId", '')::integer,
                p.rank, p.time, p."latestTime"
         FROM jsonb_to_recordset($3::jsonb) AS p(
           id bigint, banner smallint, "itemId" text, rank smallint,
           time timestamp, "latestTime" timestamp
         )
         ON CONFLICT (user_id, uid, id) DO UPDATE SET
           item_id = excluded.item_id,
           rank = excluded.rank,
           pulled_at = excluded.pulled_at,
           latest_pulled_at = excluded.latest_pulled_at`,
        [userId, uid, JSON.stringify(pulls)],
      );
    }

    if (JSON.stringify(history.reads) !== JSON.stringify(before.reads)) {
      await client.query(
        "DELETE FROM public.user_pull_reads WHERE user_id = $1 AND uid = $2",
        [userId, uid],
      );
      await client.query(
        `INSERT INTO public.user_pull_reads
           (user_id, uid, banner, first_id, last_id, pulls)
         SELECT $1, $2, r.banner, r.first, r.last, r.count
         FROM jsonb_to_recordset($3::jsonb) AS r(
           banner smallint, first bigint, last bigint, count integer
         )`,
        [userId, uid, JSON.stringify(history.reads)],
      );
    }

    if (added > 0) {
      const { rows } = await client.query(
        `SELECT count(*)::int AS pulls FROM public.user_pulls
         WHERE user_id = $1`,
        [userId],
      );
      if ((rows[0] as { pulls: number }).pulls > MAX_SAVED_PULLS) {
        throw error(400, "Too many pulls.");
      }
    }
    return { added };
  });
}
