/**
 * Rules (ADR-0046), checked on random files against the rule spelled out:
 * no code shows at or after its end, a file 48 hours old shows none, every
 * other code shows, and a file with any broken part is refused whole.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  NO_CODES,
  parseCodesFile,
  shownCodes,
  type CodesFile,
} from "./redemption-codes.ts";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-28T22:00:00Z");
const example = (): unknown =>
  JSON.parse(
    readFileSync(
      new URL("./redemption-codes.example.json", import.meta.url),
      "utf8",
    ),
  );

function randomFile(seed: number): CodesFile & { updatedAt: string } {
  const { next, int } = prng(seed);
  return {
    format: 1,
    updatedAt: new Date(NOW - int(60) * HOUR).toISOString(),
    codes: Array.from({ length: int(6) }, (_, i) => ({
      codes: next() < 0.2 ? [`A${i}`, `B${i}`] : [`A${i}`],
      region: next() < 0.8 ? "global" : "asia",
      rewards:
        next() < 0.2
          ? null
          : [
              {
                id: 201,
                name: "Primogem",
                icon: "UI_ItemIcon_201",
                count: 1 + int(100),
              },
            ],
      endsAt:
        next() < 0.4
          ? null
          : new Date(NOW + (int(80) - 20) * HOUR).toISOString(),
    })),
  };
}

describe("shownCodes", () => {
  it("shows exactly the codes that haven't ended, from a fresh file", () => {
    let shown = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const file = parseCodesFile(randomFile(seed)) as CodesFile & {
        updatedAt: string;
      };
      const stale = Date.parse(file.updatedAt) + 48 * HOUR;
      const edges = [
        stale,
        ...file.codes.flatMap((c) => (c.endsAt ? [Date.parse(c.endsAt)] : [])),
      ];
      for (const at of [NOW, ...edges.flatMap((e) => [e - 1, e, e + 1])]) {
        const want: string[] = [];
        for (const c of file.codes) {
          const last = c.endsAt === null ? Infinity : Date.parse(c.endsAt) - 1;
          if (at <= last && at <= stale - 1) want.push(c.codes[0]);
        }
        shown += want.length;
        assert.deepEqual(
          shownCodes(file, at).map((c) => c.codes[0]),
          want,
          `seed ${seed} at ${at - NOW}`,
        );
      }
    }
    // Otherwise it could pass on empty lists.
    assert.ok(shown > 2000, `only ${shown} shown`);
  });

  it("shows none before the first upload", () => {
    assert.deepEqual(shownCodes(NO_CODES, NOW), []);
  });
});

describe("parseCodesFile", () => {
  it("reads a real pipeline file as it is", () => {
    const file = parseCodesFile(example());
    assert.deepEqual(file, example());
    assert.equal(shownCodes(file, NOW).length, 9);
  });

  it("refuses a file with any broken part", () => {
    const broken: [path: string, value: unknown][] = [
      ["format", 2],
      ["updatedAt", null],
      ["updatedAt", "yesterday"],
      ["updatedAt", "2026-13-40T00:00:00Z"],
      ["codes", {}],
      ["codes.0", null],
      ["codes.0.codes", []],
      ["codes.0.codes", "GOOD"],
      ["codes.0.codes.0", "A&B=1"],
      ["codes.0.codes.0", "X".repeat(31)],
      ["codes.0.codes.0", 5],
      ["codes.0.region", "cn"],
      ["codes.0.rewards", undefined],
      ["codes.0.rewards", []],
      ["codes.0.rewards.0", null],
      ["codes.0.rewards.0.id", "201"],
      ["codes.0.rewards.0.name", 1],
      ["codes.0.rewards.0.icon", "../../x"],
      ["codes.0.rewards.0.icon", null],
      ["codes.0.rewards.0.count", 0],
      ["codes.0.rewards.0.count", "3"],
      ["codes.0.endsAt", undefined],
      // Without a zone, browsers would each read their own time.
      ["codes.0.endsAt", "2027-01-10T00:00:00"],
    ];
    for (const [path, value] of broken) {
      const copy = example() as Record<string, unknown>;
      const keys = path.split(".");
      const last = keys.pop()!;
      let at = copy;
      for (const key of keys) at = at[key] as Record<string, unknown>;
      at[last] = value;
      assert.throws(
        () => parseCodesFile(copy),
        /malformed/,
        `${path}=${value}`,
      );
    }
    for (const bad of [null, "", [], { error: "oops" }]) {
      assert.throws(() => parseCodesFile(bad), /malformed/);
    }
  });
});
