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
import { accountDeletion } from "./account-deletion.ts";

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
  return { db, post, signUp };
}

describe("account deletion", () => {
  it("removes the app's data, then only that user's account", async () => {
    const deleted: string[] = [];
    const { db, post, signUp } = setup(async (id) => {
      assert.ok(
        db.user.some((user) => user.id === id),
        "data goes before the user",
      );
      deleted.push(id);
    });
    const mine = await signUp("mine@example.com");
    const other = await signUp("other@example.com");

    const res = await post("/delete-user", {}, { cookie: mine.cookie });

    assert.equal(res.status, 200);
    assert.deepEqual(deleted, [mine.id]);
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

  it("keeps the account when its data could not be deleted", async () => {
    const { db, post, signUp } = setup(async () => {
      throw new Error("database is down");
    });
    const { cookie } = await signUp("mine@example.com");

    const res = await post("/delete-user", {}, { cookie }).catch(() => null);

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
    const { cookie } = await signUp("mine@example.com");
    db.session[0].createdAt = new Date(Date.now() - 25 * 60 * 60 * 1000);

    const res = await post("/delete-user", {}, { cookie });

    assert.equal(res.status, 400);
    // The client matches on this code to ask for a new sign-in.
    const { code } = (await res.json()) as { code?: string };
    assert.equal(code, "SESSION_EXPIRED");
    assert.equal(called, false);
    assert.equal(db.user.length, 1);
  });

  it("refuses without a session, or from another site", async () => {
    let called = false;
    const { post, signUp } = setup(async () => {
      called = true;
    });
    const { cookie } = await signUp("mine@example.com");

    assert.equal((await post("/delete-user", {})).status, 401);
    const foreign = await post(
      "/delete-user",
      {},
      { cookie, Origin: "https://evil.example" },
    );
    assert.equal(foreign.status, 403);
    assert.equal(called, false);
  });
});
