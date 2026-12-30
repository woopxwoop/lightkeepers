/**
 * The real Better Auth endpoint on an in-memory database. Email sign-up is
 * only here to get a session without an OAuth provider.
 *
 * Run: pnpm exec tsx --test src/lib/server/account-deletion.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { CONFIRMED_ACCOUNT_HEADER } from "../account-header.ts";
import {
  accountDeletion,
  deleteAccountRows,
  isAccountDeleted,
} from "./account-deletion.ts";

const ORIGIN = "http://localhost:3000";

type Row = Record<string, unknown>;

function setup(deleteData: (userId: string) => Promise<void>) {
  const db = {
    user: [] as Row[],
    session: [] as Row[],
    account: [] as Row[],
    verification: [] as Row[],
  };
  const auth = betterAuth({
    database: memoryAdapter(db),
    secret: "test-secret-that-is-long-enough-for-better-auth",
    baseURL: ORIGIN,
    logger: { disabled: true },
    emailAndPassword: { enabled: true },
    user: { deleteUser: accountDeletion(deleteData) },
  });
  const post = (path: string, body: unknown, headers: HeadersInit = {}) =>
    auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: ORIGIN,
          ...headers,
        },
        body: JSON.stringify(body),
      }),
    );
  async function signUp(
    email: string,
  ): Promise<{ id: string; cookie: string }> {
    const res = await post("/sign-up/email", {
      email,
      password: "correct horse battery",
      name: email,
    });
    assert.equal(res.status, 200);
    const { user } = (await res.json()) as { user: { id: string } };
    const cookie = res.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    return { id: user.id, cookie };
  }
  return { auth, db, post, signUp };
}

describe("account deletion", () => {
  it("removes the app's data, then only that user's account", async () => {
    const deleted: string[] = [];
    const { auth, db, post, signUp } = setup(async (id) => {
      assert.ok(
        db.user.some((user) => user.id === id),
        "data goes before the user",
      );
      deleted.push(id);
    });
    const mine = await signUp("mine@example.com");
    const other = await signUp("other@example.com");

    const res = await post(
      "/delete-user",
      {},
      {
        cookie: mine.cookie,
        [CONFIRMED_ACCOUNT_HEADER]: mine.id,
      },
    );

    assert.equal(res.status, 200);
    assert.deepEqual(deleted, [mine.id]);
    assert.equal(await isAccountDeleted(auth, mine.id), true);
    assert.equal(await isAccountDeleted(auth, other.id), false);
    assert.deepEqual(
      db.user.map((user) => user.id),
      [other.id],
    );
    for (const rows of [db.session, db.account]) {
      assert.deepEqual(
        rows.map((row) => row.userId),
        [other.id],
      );
    }
  });

  it("succeeds when the user row already went with the data", async () => {
    const { db, post, signUp } = setup(async (id) => {
      db.user = db.user.filter((row) => row.id !== id);
      db.session = db.session.filter((row) => row.userId !== id);
      db.account = db.account.filter((row) => row.userId !== id);
    });
    const { id, cookie } = await signUp("mine@example.com");

    const res = await post(
      "/delete-user",
      {},
      {
        cookie,
        [CONFIRMED_ACCOUNT_HEADER]: id,
      },
    );

    assert.equal(res.status, 200);
    assert.equal(db.user.length, 0);
  });

  it("keeps the account when its data could not be deleted", async () => {
    const { db, post, signUp } = setup(async () => {
      throw new Error("database is down");
    });
    const { id, cookie } = await signUp("mine@example.com");

    const res = await post(
      "/delete-user",
      {},
      {
        cookie,
        [CONFIRMED_ACCOUNT_HEADER]: id,
      },
    ).catch(() => null);

    assert.notEqual(res?.status, 200);
    assert.equal(db.user.length, 1);
    assert.equal(db.session.length, 1);
    assert.equal(db.account.length, 1);
  });

  it("deletes nothing on a session older than a day", async () => {
    let called = false;
    const { db, post, signUp } = setup(async () => {
      called = true;
    });
    const { id, cookie } = await signUp("mine@example.com");
    db.session[0].createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);

    const res = await post(
      "/delete-user",
      {},
      {
        cookie,
        [CONFIRMED_ACCOUNT_HEADER]: id,
      },
    );

    assert.equal(res.status, 400);
    // The client matches on this code to ask for a new sign-in.
    const { code } = (await res.json()) as { code?: string };
    assert.equal(code, "SESSION_EXPIRED");
    assert.equal(called, false);
    assert.equal(db.user.length, 1);
  });

  it("deletes nobody when the session is not the confirmed account", async () => {
    let called = false;
    const { db, post, signUp } = setup(async () => {
      called = true;
    });
    const confirmed = await signUp("confirmed@example.com");
    const other = await signUp("other@example.com");

    const switched = await post(
      "/delete-user",
      {},
      { cookie: other.cookie, [CONFIRMED_ACCOUNT_HEADER]: confirmed.id },
    );
    const unnamed = await post("/delete-user", {}, { cookie: other.cookie });

    assert.equal(switched.status, 409);
    assert.equal(unnamed.status, 409);
    assert.equal(called, false);
    assert.equal(db.user.length, 2);
    assert.equal(db.session.length, 2);
  });

  it("doesn't take a sign-out for a deletion", async () => {
    const { auth, db, post, signUp } = setup(async () => {});
    const { id, cookie } = await signUp("mine@example.com");
    assert.equal((await post("/sign-out", {}, { cookie })).status, 200);
    assert.equal(db.session.length, 0);
    assert.equal(await isAccountDeleted(auth, id), false);
  });

  it("refuses without a session, or from another site", async () => {
    let called = false;
    const { post, signUp } = setup(async () => {
      called = true;
    });
    const { id, cookie } = await signUp("mine@example.com");

    assert.equal((await post("/delete-user", {})).status, 401);
    const foreign = await post(
      "/delete-user",
      {},
      {
        cookie,
        [CONFIRMED_ACCOUNT_HEADER]: id,
        Origin: "https://evil.example",
      },
    );
    assert.equal(foreign.status, 403);
    assert.equal(called, false);
  });
});

describe("deleteAccountRows", () => {
  /** A pool that records queries and fails any matching `failOn`. */
  function fakePool(failOn: RegExp | null) {
    const queries: string[] = [];
    const released: (Error | undefined)[] = [];
    const pool = {
      connect: async () => ({
        query: async (text: string, values?: unknown[]) => {
          queries.push(text);
          if (text.startsWith("DELETE")) assert.deepEqual(values, ["u1"]);
          if (failOn?.test(text)) throw new Error("database is down");
        },
        release: (err?: Error) => void released.push(err),
      }),
    };
    return { pool, queries, released };
  }

  it("commits the data and the user together, the user last", async () => {
    const { pool, queries, released } = fakePool(null);
    await deleteAccountRows(pool, "u1");
    assert.equal(queries[0], "BEGIN");
    // The import lock comes before any row, or the two can deadlock.
    const lock = queries.findIndex((sql) => sql.includes("'pulls:'"));
    assert.ok(lock > 0);
    assert.ok(lock < queries.findIndex((sql) => sql.startsWith("DELETE")));
    assert.equal(queries.at(-1), "COMMIT");
    assert.match(queries.at(-2)!, /DELETE FROM "user"/);
    for (const table of [
      "user_rosters",
      "user_calculator_goals",
      "user_audit_ignored",
      "user_achievements",
      "user_materials",
      "app_keys",
    ]) {
      assert.ok(
        queries.some((sql) => sql.includes(table)),
        table,
      );
    }
    assert.deepEqual(released, [undefined]);
  });

  it("rolls everything back when any delete fails", async () => {
    for (const failOn of [/user_calculator_goals/, /"user"/]) {
      const { pool, queries, released } = fakePool(failOn);
      await assert.rejects(deleteAccountRows(pool, "u1"), /database is down/);
      assert.equal(queries.at(-1), "ROLLBACK");
      assert.ok(!queries.includes("COMMIT"));
      assert.deepEqual(released, [undefined]);
    }
  });

  it("closes a connection that could not roll back", async () => {
    const { pool, released } = fakePool(/DELETE|ROLLBACK/);
    await assert.rejects(deleteAccountRows(pool, "u1"));
    assert.ok(released[0] instanceof Error);
  });
});
