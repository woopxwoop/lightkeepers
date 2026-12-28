import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  COMMA,
  countEase,
  follow,
  reached,
  room,
  type Shown,
} from "./count-motion.ts";

const format = new Intl.NumberFormat("en-US");
const text = (n: number) => format.format(Math.round(n));
/** Width in digits of what is drawn, with the space kept before it. */
const width = (shown: Shown) =>
  [...text(shown.value)].reduce((w, c) => w + (c === "," ? COMMA : 1), 0) +
  room(shown);

describe("follow", () => {
  it("counts when the turn changed, and shows other changes at once", () => {
    const next = follow(8, 0);
    assert.equal(next(8, 0, 1).value, 8);
    assert.equal(next(23, 1, 0).value, 8);
    assert.equal(next(23, 1, 0.4).value, 14);
    assert.equal(next(23, 1, 1).value, 23);
    // A pickup, at rest and then while counting.
    assert.equal(next(24, 1, 1).value, 24);
    assert.equal(next(9, 2, 0.5).value, 16.5);
    assert.equal(next(30, 2, 0.6).value, 30);
    assert.equal(next(30, 2, 0.7).value, 30);
  });

  it("keeps its place when started again on the way to the same value", () => {
    const next = follow(8, 0);
    const before = next(23, 1, 0.05);
    assert.deepEqual(next(23, 2, 0), before);
  });

  it("stays still when the switch leaves the value as it was", () => {
    const next = follow(1_250_000, 0);
    for (const progress of [0, 0.3, 1])
      assert.deepEqual(next(1_250_000, 1, progress), {
        value: 1_250_000,
        low: 1_250_000,
        high: 1_250_000,
      });
  });
});

describe("room", () => {
  it("is open when a digit appears, and closed at both ends", () => {
    const at = (value: number) => room({ value, low: 8, high: 23 });
    assert.equal(at(8), 0);
    assert.ok(Math.abs(at(9.499) - 1) < 0.001);
    assert.equal(at(9.5), 0);
    assert.equal(at(23), 0);
  });

  it("makes space for the comma too", () => {
    const shown = { value: 999.499, low: 648, high: 1284 };
    assert.ok(Math.abs(room(shown) - 1 - COMMA) < 0.001);
  });
});

describe("reached", () => {
  it("is there, on its way or not there", () => {
    assert.equal(reached({ value: 16, low: 14, high: 16 }, 14), 1);
    assert.equal(reached({ value: 11, low: 9, high: 11 }, 14), 0);
    assert.equal(reached({ value: 40, low: 40, high: 96 }, 96), 0);
    assert.equal(reached({ value: 96, low: 40, high: 96 }, 96), 1);
    const half = reached({ value: 85, low: 40, high: 96 }, 96);
    assert.ok(half > 0 && half < 1);
  });
});

/**
 * However the switch is flipped, a count goes on from what shows, never leaves
 * the two values it is between, ends on the exact number, and neither its width
 * nor its tick jumps.
 */
it("holds for random flips, stopped at random moments", () => {
  let interrupted = 0;
  let crossed = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const r = prng(seed);
    const some = () => r.int(10 ** (1 + r.int(5)));
    const [off, on, needed] = [some(), some(), 1 + some()];
    const [low, high] = [Math.min(off, on), Math.max(off, on)];
    const steepest = slope(low, high);
    const say = `seed ${seed}: ${off} to ${on} of ${needed}`;
    const next = follow(off, 0);
    let shown = next(off, 0, 1);
    for (let turn = 1; turn <= 6; turn++) {
      const target = turn % 2 ? on : off;
      const stop = r.int(3) ? r.next() : 1;
      if (stop < 1) interrupted++;
      const steps = 400;
      for (let i = 0; i <= steps * stop; i++) {
        const before = shown;
        shown = next(target, turn, countEase(i / steps));
        assert.ok(shown.value >= low && shown.value <= high, say);
        if (i === 0) assert.equal(shown.value, before.value, say);
        if (text(before.value).length !== text(shown.value).length) crossed++;
        const share = Math.abs(shown.value - before.value) / (high - low || 1);
        assert.ok(
          Math.abs(width(shown) - width(before)) <= share * steepest + 1e-9,
          `${say}: width`,
        );
        const tick = Math.abs(reached(shown, needed) - reached(before, needed));
        assert.ok(tick <= share * 3 + 1e-9, `${say}: tick`);
      }
      if (stop === 1) {
        shown = next(target, turn, 1);
        assert.deepEqual(
          shown,
          { value: target, low: target, high: target },
          say,
        );
        assert.equal(room(shown), 0, say);
      }
    }
  }
  assert.ok(interrupted > 100 && crossed > 100);
});

/** How fast the space before each new digit may change, over the whole move. */
function slope(low: number, high: number) {
  let sum = 0;
  for (let ten = 10; ten - 0.5 <= high; ten *= 10)
    if (ten - 0.5 > low)
      sum += (1.5 * (1 + COMMA) * (high - low)) / (ten - 0.5 - low);
  return sum;
}
