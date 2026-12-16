import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_NAME_ID_LENGTH,
  MAX_ROSTER_CHARACTERS,
  assertNoDbError,
  requireAccountId,
  requireCharacterNameIds,
  requireFiniteInteger,
  requireIntegerInRange,
  requireJsonObject,
  requireNumberInRange,
  requireUser,
} from "./core.ts";

const isBadRequest = (value: unknown): boolean =>
  typeof value === "object" &&
  value !== null &&
  "status" in value &&
  value.status === 400;

const hasStatus =
  (status: number) =>
  (value: unknown): boolean =>
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    value.status === status;

describe("core request validation", () => {
  it("accepts object JSON and rejects null, array, or malformed JSON", async () => {
    const body = await requireJsonObject(
      new Request("http://localhost", {
        method: "POST",
        body: JSON.stringify({ ok: true }),
      }),
    );
    assert.equal(body.ok, true);

    await assert.rejects(
      requireJsonObject(
        new Request("http://localhost", { method: "POST", body: "null" }),
      ),
      isBadRequest,
    );
    await assert.rejects(
      requireJsonObject(
        new Request("http://localhost", {
          method: "POST",
          body: JSON.stringify([1, 2]),
        }),
      ),
      isBadRequest,
    );
    await assert.rejects(
      requireJsonObject(
        new Request("http://localhost", { method: "POST", body: "{" }),
      ),
      isBadRequest,
    );
  });

  it("accepts only something shaped like an account id", () => {
    assert.equal(requireAccountId("aB3_x-9"), "aB3_x-9");
    for (const bad of [undefined, 7, "", "a b", "a".repeat(65)]) {
      assert.throws(() => requireAccountId(bad), isBadRequest);
    }
  });

  it("requires finite integers and bounded finite numbers", () => {
    assert.equal(requireFiniteInteger(3, "bad"), 3);
    assert.throws(() => requireFiniteInteger(3.5, "bad"), isBadRequest);
    assert.throws(() => requireFiniteInteger("3", "bad"), isBadRequest);
    assert.throws(() => requireFiniteInteger(Number.NaN, "bad"), isBadRequest);
    assert.throws(
      () => requireFiniteInteger(Number.POSITIVE_INFINITY, "bad"),
      isBadRequest,
    );

    assert.equal(requireNumberInRange(0.3, 0, 1, "bad"), 0.3);
    assert.equal(requireNumberInRange(0, 0, 1, "bad"), 0);
    assert.equal(requireNumberInRange(1, 0, 1, "bad"), 1);
    assert.throws(
      () => requireNumberInRange(Number.NaN, 0, 1, "bad"),
      isBadRequest,
    );
    assert.throws(() => requireNumberInRange(-0.1, 0, 1, "bad"), isBadRequest);
    assert.throws(() => requireNumberInRange(1.1, 0, 1, "bad"), isBadRequest);
    assert.throws(() => requireNumberInRange("0.3", 0, 1, "bad"), isBadRequest);

    assert.equal(requireIntegerInRange(3, 1, 10, "bad"), 3);
    assert.throws(() => requireIntegerInRange(3.5, 1, 10, "bad"), isBadRequest);
    assert.throws(() => requireIntegerInRange(0, 1, 10, "bad"), isBadRequest);
  });

  it("validates character name_id arrays", () => {
    assert.deepEqual(requireCharacterNameIds(["Furina"]), ["Furina"]);
    assert.throws(() => requireCharacterNameIds(null), isBadRequest);
    assert.throws(() => requireCharacterNameIds([""]), isBadRequest);
    assert.throws(
      () =>
        requireCharacterNameIds(
          Array.from({ length: MAX_ROSTER_CHARACTERS + 1 }, (_, i) => `c${i}`),
        ),
      isBadRequest,
    );
    assert.throws(
      () => requireCharacterNameIds(["x".repeat(MAX_NAME_ID_LENGTH + 1)]),
      isBadRequest,
    );
  });

  it("requireUser returns the session user or 401", () => {
    const user = { id: "u1" } as App.Locals["user"];
    assert.equal(requireUser({ user, session: null }), user);
    assert.throws(
      () => requireUser({ user: null, session: null }),
      hasStatus(401),
    );
  });

  it("assertNoDbError ignores null and maps real errors to 500", () => {
    assert.doesNotThrow(() => assertNoDbError("test", null));
    assert.throws(
      () => assertNoDbError("test", new Error("db")),
      hasStatus(500),
    );
  });
});
