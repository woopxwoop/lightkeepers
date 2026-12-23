/**
 * App keys: what a code or key is worth, and to whom.
 *
 * Run: pnpm exec tsx --test src/lib/server/app-keys.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import {
  appKeyTable,
  challengeOf,
  CODE_LIFETIME_MS,
  MAX_APPS,
  bearerAppKey,
  type AppKeyDb,
} from "./app-keys.ts";

type Row = Record<string, string | null>;

describe("bearerAppKey", () => {
  const request = (authorization?: string) =>
    new Request(
      "http://x",
      authorization ? { headers: { authorization } } : {},
    );

  it("reads only a whole, well-formed app key", () => {
    const key = "lkapp_" + "a".repeat(43);
    assert.equal(bearerAppKey(request("Bearer " + key)), key);
    for (const header of [
      undefined,
      key,
      "Bearer " + key + "x",
      "Bearer ",
      "Basic " + key,
      "Bearer lksync_" + "a".repeat(43),
      "Bearer LKAPP_" + "a".repeat(43),
    ]) {
      assert.equal(bearerAppKey(request(header)), null, header);
    }
  });

  it("accepts exactly 43 base64url characters after the app prefix", () => {
    const { int } = prng(37);
    const alphabet =
      "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_";
    for (let i = 0; i < 100; i++) {
      const secret = Array.from(
        { length: 42 + int(3) },
        () => alphabet[int(alphabet.length)],
      ).join("");
      const key = "lkapp_" + secret;
      assert.equal(
        bearerAppKey(request("bearer " + key)),
        secret.length === 43 ? key : null,
      );
      assert.equal(
        bearerAppKey(request("Bearer " + key.slice(0, -1) + "+")),
        null,
      );
    }
  });
});

/** The table's CHECK: a row is a waiting code or a key, never both. */
function checked(row: Row): Row {
  const parts = [row.code_hash, row.challenge, row.code_expires_at];
  const set = parts.filter((part) => part != null).length;
  assert.equal(set, row.key_hash == null ? 3 : 0, "row breaks the CHECK");
  return row;
}

/** `app_keys` in memory: filters collect, and the query runs when awaited. */
function fakeDb() {
  let rows: Row[] = [];
  let nextId = 0;
  const query = (run: (matches: (row: Row) => boolean) => Row[]) => {
    const tests: ((row: Row) => boolean)[] = [];
    const add = (test: (row: Row) => boolean) => (tests.push(test), chain);
    const chain = {
      eq: (column: string, value: string) =>
        add((row) => row[column] === value),
      gt: (column: string, value: string) =>
        add((row) => row[column] !== null && row[column]! > value),
      is: (column: string) => add((row) => row[column] === null),
      not: (column: string) => add((row) => row[column] !== null),
      select: () => chain,
      then: (done: (result: unknown) => unknown) =>
        Promise.resolve({
          data: run((row) => tests.every((test) => test(row))).map((row) => ({
            ...row,
          })),
          error: null,
        }).then(done),
    };
    return chain;
  };
  const db = {
    from: () => ({
      select: () => query((matches) => rows.filter(matches)),
      insert: (row: Row) =>
        query(() => {
          rows.push(
            checked({
              id: `id${nextId++}`,
              key_hash: null,
              last_used_at: null,
              created_at: "",
              ...row,
            }),
          );
          return [];
        }),
      update: (patch: Row) =>
        query((matches) =>
          rows.filter(matches).map((row) => checked(Object.assign(row, patch))),
        ),
      delete: () =>
        query((matches) => {
          const gone = rows.filter(matches);
          rows = rows.filter((row) => !gone.includes(row));
          return gone;
        }),
    }),
  } as unknown as AppKeyDb;
  return { db, rows: () => rows };
}

const verifier = (n: number) => String(n).padStart(43, "v");

async function connect(
  keys: ReturnType<typeof appKeyTable>,
  user: string,
  name = "PC",
) {
  const { code } = await keys.allow(user, name, challengeOf(verifier(1)));
  return (await keys.trade(code!, verifier(1))).key!;
}

describe("appKeyTable", () => {
  it("matches the PKCE example in RFC 7636", () => {
    assert.equal(
      challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("stores no code and no key", async () => {
    const { db, rows } = fakeDb();
    const keys = appKeyTable(db);
    const { code } = await keys.allow("a", "PC", challengeOf(verifier(1)));
    assert.ok(!JSON.stringify(rows()).includes(code!));
    const { key } = await keys.trade(code!, verifier(1));
    assert.match(key!, /^lkapp_[\w-]{43}$/);
    assert.ok(!JSON.stringify(rows()).includes(key!.slice(6)));
  });

  it("keeps one key per computer, and lists no waiting code", async () => {
    const keys = appKeyTable(fakeDb().db);
    const desk = await connect(keys, "a", "Desk");
    const laptop = await connect(keys, "a", "Laptop");
    await keys.allow("a", "Waiting", challengeOf(verifier(2)));
    const { apps } = await keys.list("a");
    assert.deepEqual(apps.map(({ name }) => name).sort(), ["Desk", "Laptop"]);
    assert.equal((await keys.userFor(desk)).userId, "a");
    assert.equal((await keys.userFor(laptop)).userId, "a");
  });

  it("allows no more than the limit", async () => {
    const keys = appKeyTable(fakeDb().db);
    for (let i = 0; i < MAX_APPS; i++) await connect(keys, "a");
    const { code, full } = await keys.allow("a", "PC", "c");
    assert.deepEqual({ code, full }, { code: null, full: true });
    assert.equal((await keys.allow("b", "PC", "c")).full, false);
  });

  /**
   * The rule: a code becomes a key at most once, only for the app that asked
   * and before it expires, and a key works for its own account until ended.
   */
  it("holds the rule over random orders of events", async () => {
    let traded = 0;
    let refused = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const { int } = prng(seed);
      let now = Date.parse("2026-12-22");
      const keys = appKeyTable(fakeDb().db, () => now);
      const users = ["a", "b"];
      type Code = { user: string; code: string; ask: number; until: number };
      const codes: Code[] = [];
      /** Codes a trade must accept. */
      let open: Code[] = [];
      const live = new Map<string, string>();
      const dead: [string, string][] = [];
      const end = (key: string) => {
        dead.push([key, live.get(key)!]);
        live.delete(key);
      };

      for (let step = 0; step < 40; step++) {
        const user = users[int(2)];
        const what = int(6);
        if (what === 0) {
          const ask = int(3);
          const { code, full } = await keys.allow(
            user,
            "PC",
            challengeOf(verifier(ask)),
          );
          const count = [...live.values()].filter((u) => u === user).length;
          assert.equal(full, count >= MAX_APPS);
          if (!code) continue;
          open = open.filter((c) => c.user !== user);
          const made = { user, code, ask, until: now + CODE_LIFETIME_MS };
          codes.push(made);
          open.push(made);
        } else if (what <= 2 && codes.length) {
          const pick = codes[Math.max(0, codes.length - 1 - int(3))];
          const ask = int(2) ? pick.ask : int(3);
          const good =
            open.includes(pick) && ask === pick.ask && now < pick.until;
          // Two at once, as when a request is sent again.
          const keysMade = (
            await Promise.all([
              keys.trade(pick.code, verifier(ask)),
              keys.trade(pick.code, verifier(ask)),
            ])
          ).flatMap(({ key }) => key ?? []);
          assert.equal(keysMade.length, good ? 1 : 0, `seed ${seed}`);
          if (good) {
            traded++;
            open = open.filter((c) => c !== pick);
            live.set(keysMade[0], pick.user);
          } else refused++;
        } else if (what === 3) {
          const { apps } = await keys.list(user);
          const mine = [...live].filter(([, u]) => u === user);
          assert.equal(apps.length, mine.length);
          if (!apps.length) continue;
          // The other account can't end it.
          const { id } = apps[int(apps.length)];
          await keys.revoke(user === "a" ? "b" : "a", id);
          assert.equal((await keys.list(user)).apps.length, mine.length);
          await keys.revoke(user, id);
          for (const [key] of mine)
            if (!(await keys.userFor(key)).userId) end(key);
          assert.equal(
            [...live.values()].filter((u) => u === user).length,
            mine.length - 1,
          );
        } else if (what === 4 && live.size) {
          const key = [...live.keys()][int(live.size)];
          await keys.revokeKey(key);
          end(key);
        } else now += int(4) * 60_000 + int(2);

        for (const [key, owner] of live)
          assert.equal((await keys.userFor(key)).userId, owner);
        for (const [key] of dead)
          assert.equal((await keys.userFor(key)).userId, null);
      }
    }
    assert.ok(traded > 300 && refused > 300, `${traded} / ${refused}`);
  });
});
