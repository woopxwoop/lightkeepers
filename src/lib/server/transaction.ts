/** One Postgres transaction on a pooled connection: all of `work` or nothing. */

type Client = {
  query(text: string, values?: unknown[]): Promise<unknown>;
  /** Passing an error closes the connection instead of reusing it. */
  release(err?: Error): void;
};

export async function inTransaction<C extends Client, T>(
  pool: { connect(): Promise<C> },
  work: (client: C) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout = '20s'");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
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
