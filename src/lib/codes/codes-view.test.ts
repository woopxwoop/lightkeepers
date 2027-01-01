import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  endsLabel,
  redeemUrl,
  sortedCodes,
  updatedLabel,
} from "./codes-view.ts";
import { shownCodes, type CodesFile } from "./redemption-codes.ts";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-28T22:00:00Z");

describe("sortedCodes", () => {
  /**
   * Rule: every code that works shows once; none without Primogems comes
   * before one with them, and within each half none comes before one that
   * ends sooner. Codes that tie keep the file's order.
   */
  it("puts Primogems first, then the soonest end, and loses nothing", () => {
    let compared = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const { next, int } = prng(seed);
      const file: CodesFile = {
        format: 1,
        updatedAt: new Date(NOW - int(50) * HOUR).toISOString(),
        codes: Array.from({ length: int(8) }, (_, i) => ({
          codes: [`CODE${i}`],
          region: "global",
          rewards:
            next() < 0.2
              ? null
              : [202, ...(next() < 0.5 ? [201] : [])].map((id) => ({
                  id,
                  name: `${id}`,
                  icon: `UI_ItemIcon_${id}`,
                  count: 1,
                })),
          endsAt:
            next() < 0.4
              ? null
              : new Date(NOW + (int(6) - 1) * HOUR).toISOString(),
        })),
      };
      const before = structuredClone(file);
      const sorted = sortedCodes(file, NOW);
      assert.deepEqual(file, before, `seed ${seed} changed the file`);
      assert.deepEqual(
        new Set(sorted),
        new Set(shownCodes(file, NOW)),
        `seed ${seed}`,
      );
      assert.equal(sorted.length, shownCodes(file, NOW).length);
      for (let i = 1; i < sorted.length; i++) {
        const [a, b] = [sorted[i - 1], sorted[i]];
        const has = (c: typeof a) => !!c.rewards?.find((r) => r.id === 201);
        const at = (c: typeof a) => (c.endsAt ? Date.parse(c.endsAt) : 1e15);
        const place = (c: typeof a) => file.codes.indexOf(c);
        compared++;
        const right =
          has(a) !== has(b)
            ? has(a)
            : at(a) !== at(b)
              ? at(a) < at(b)
              : place(a) < place(b);
        assert.ok(right, `seed ${seed}: ${a.codes} before ${b.codes}`);
      }
    }
    assert.ok(compared > 2000, `only ${compared} pairs`);
  });
});

describe("sortedCodes with new codes", () => {
  it("puts them first, each part in the usual order", () => {
    const example = JSON.parse(
      readFileSync(
        new URL("./redemption-codes.example.json", import.meta.url),
        "utf8",
      ),
    ) as CodesFile;
    const usual = sortedCodes(example, NOW);
    for (let seed = 1; seed <= 200; seed++) {
      const { next } = prng(seed);
      const fresh = usual.filter(() => next() < 0.4);
      assert.deepEqual(
        sortedCodes(
          example,
          NOW,
          fresh.flatMap(({ codes }) => codes),
        ),
        [...fresh, ...usual.filter((code) => !fresh.includes(code))],
        `seed ${seed}`,
      );
    }
  });
});

describe("endsLabel", () => {
  const end = "2027-01-09T16:00:00.000Z"; // midnight in Shanghai

  it("names the last day the code works, on the player's calendar", () => {
    assert.equal(endsLabel(end, NOW, "America/Chicago"), "Ends Jan 9");
    assert.equal(endsLabel(end, NOW, "Asia/Shanghai"), "Ends Jan 9");
    assert.equal(endsLabel(end, NOW, "Pacific/Auckland"), "Ends Jan 10");
  });

  it("says today only on that day, not a year before", () => {
    const at = (iso: string) => endsLabel(end, Date.parse(iso), "UTC");
    assert.equal(at("2027-01-09T00:00:00Z"), "Ends today");
    assert.equal(at("2027-01-08T23:59:59Z"), "Ends Jan 9");
    assert.equal(at("2026-01-09T12:00:00Z"), "Ends Jan 9");
  });
});

it("updatedLabel counts minutes, then hours", () => {
  const ago = (ms: number) =>
    updatedLabel(new Date(NOW - ms).toISOString(), NOW);
  assert.equal(ago(59_000), "Updated just now");
  // A device clock behind ours.
  assert.equal(ago(-5 * HOUR), "Updated just now");
  assert.equal(ago(40 * 60_000), "Updated 40 min ago");
  assert.equal(ago(HOUR), "Updated 1 h ago");
  assert.equal(ago(47.9 * HOUR), "Updated 47 h ago");
});

it("redeemUrl fills in the code on the official page", () => {
  assert.equal(
    redeemUrl("HAPPYNEWYEAR"),
    "https://genshin.hoyoverse.com/en/gift?code=HAPPYNEWYEAR",
  );
});
