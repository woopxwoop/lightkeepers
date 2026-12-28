import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { isUid, uidProblem, uidServer } from "./uid.ts";

describe("isUid", () => {
  it("takes nine digits, or ten on newer accounts", () => {
    assert.ok(isUid("600000001"));
    assert.ok(isUid("1800000001"));
  });

  it("refuses anything else", () => {
    const bad = {
      "too short": "60000001",
      "too long": "18000000011",
      letters: "60000000a",
      "leading zero": "060000001",
      "leading zero, ten digits": "0600000001",
      "unknown server digit": "1000000001",
      spaces: " 600000001 ",
      "line break": "600000001\n",
      "other digits": "６00000001",
      empty: "",
    };
    for (const [why, uid] of Object.entries(bad)) assert.ok(!isUid(uid), why);
    for (const value of [600000001, null, undefined, ["600000001"]]) {
      assert.ok(!isUid(value));
    }
  });
});

it("takes a UID exactly when it has a server, for random strings", () => {
  const rng = prng(1);
  const digits = "0123456789";
  let taken = 0;
  for (let run = 0; run < 20_000; run++) {
    const length = 8 + rng.int(4);
    const chars = Array.from({ length }, () => digits[rng.int(10)]);
    if (rng.int(10) === 0) chars[rng.int(length)] = " a-٣"[rng.int(4)];
    const uid = chars.join("");
    const wanted =
      (length === 9 || length === 10) &&
      chars.every((char) => digits.includes(char!)) &&
      chars[0] !== "0" &&
      chars[length - 9] !== "0";
    assert.equal(isUid(uid), wanted, uid);
    if (!wanted) continue;
    taken++;
    assert.ok(uidServer(uid).name);
  }
  assert.ok(taken > 5_000);
});

describe("uidServer", () => {
  it("knows every server", () => {
    const servers = {
      "100000001": ["China", 8],
      "200000001": ["China", 8],
      "300000001": ["China", 8],
      "400000001": ["China", 8],
      "500000001": ["China", 8],
      "600000001": ["America", -5],
      "700000001": ["Europe", 1],
      "800000001": ["Asia", 8],
      "1800000001": ["Asia", 8],
      "900000001": ["TW/HK/MO", 8],
    };
    for (const [uid, [name, offset]] of Object.entries(servers)) {
      assert.ok(isUid(uid), uid);
      assert.deepEqual(uidServer(uid), { name, offset });
    }
  });
});

describe("uidProblem", () => {
  it("says what is wrong, and nothing about a good UID", () => {
    assert.equal(uidProblem(" 600000001 "), null);
    assert.equal(uidProblem("1800000001\n"), null);
    assert.match(uidProblem("60000000a")!, /digits only/);
    assert.match(uidProblem("600 000 001")!, /digits only/);
    assert.match(uidProblem("060000001")!, /start with 0/);
    assert.match(uidProblem("60000001")!, /9 or 10 digits/);
    assert.match(uidProblem("18000000011")!, /9 or 10 digits/);
    assert.match(uidProblem("")!, /9 or 10 digits/);
    assert.match(uidProblem("1000000001")!, /No server/);
  });
});
