import assert from "node:assert/strict";
import { test } from "node:test";
import {
  after,
  cap,
  gameDay,
  levelStops,
  levelText,
  reachable,
  summary,
  talentCap,
  withLevel,
  withTalent,
  type Levels,
} from "./planner.ts";
import { random } from "./random.ts";

type Pick = ReturnType<typeof random>;

function levels(pick: Pick): Levels {
  const ascension = pick(7);
  const low = ascension ? cap(ascension - 1) : 1;
  const talent = () => 1 + pick(talentCap(ascension));
  return {
    level: low + pick(cap(ascension) - low + 1),
    ascension,
    talents: [talent(), talent(), talent()],
  };
}

function check(levels: Levels, start: Levels, label: string) {
  assert.ok(levels.level <= cap(levels.ascension), `${label}: above the level cap`);
  assert.ok(!levels.ascension || levels.level >= cap(levels.ascension - 1), `${label}: ascended early`);
  assert.ok(levels.talents.every((t) => t >= 1 && t <= talentCap(levels.ascension)), `${label}: talent`);
  assert.ok(levels.level >= start.level && levels.ascension >= start.ascension, `${label}: behind`);
  assert.ok(levels.talents.every((t, i) => t >= start.talents[i]!), `${label}: talent behind`);
}

test("a target is always reachable and never behind the start", () => {
  for (let seed = 0; seed < 4000; seed++) {
    const pick = random(seed);
    const start = levels(pick);
    let target = reachable(start, levels(pick));
    check(target, start, `seed ${seed}`);
    assert.deepEqual(reachable(start, target), target, `seed ${seed}: settles`);
    for (let i = 0; i < 6; i++) {
      if (pick(2)) {
        const stops = levelStops(start);
        const stop = stops[pick(stops.length)]!;
        target = withLevel(start, target, stop);
        const { level, ascension } = target;
        assert.deepEqual({ level, ascension }, stop, `seed ${seed}: ignored the chosen level`);
      } else {
        const [slot, talent] = [pick(3), 1 + pick(10)];
        target = withTalent(start, target, slot, talent);
        assert.equal(target.talents[slot], Math.max(talent, start.talents[slot]!), `seed ${seed}`);
      }
      check(target, start, `seed ${seed}, edit ${i}`);
    }
  }
});

test("every level cap can be chosen, before and after ascending", () => {
  const text = (level: number, ascension: number) =>
    levelStops({ level, ascension, talents: [] }).map((stop) => levelText({ ...stop, talents: [] }));
  assert.deepEqual(text(80, 5), ["80/80", "80/90", "90/90"]);
  assert.deepEqual(text(75, 5), ["75/80", "80/80", "80/90", "90/90"]);
  assert.deepEqual(text(80, 6), ["80/90", "90/90"]);
  assert.deepEqual(text(90, 6), ["90/90"]);
  for (let seed = 0; seed < 500; seed++) {
    const start = levels(random(seed));
    const stops = levelStops(start);
    for (const [i, stop] of stops.entries()) {
      check({ ...stop, talents: start.talents }, start, `seed ${seed}`);
      if (i) assert.ok(after(stop, stops[i - 1]!), `seed ${seed}: out of order`);
    }
    assert.deepEqual(stops.at(-1), { level: 90, ascension: 6 }, `seed ${seed}`);
  }
});

test("a summary is empty exactly when there is nothing to raise", () => {
  for (let seed = 0; seed < 1500; seed++) {
    const pick = random(seed);
    const start = levels(pick);
    const target = pick(4) ? reachable(start, levels(pick)) : start;
    const raises = JSON.stringify(start) !== JSON.stringify(target);
    assert.equal(summary(start, target) !== "", raises, `seed ${seed}`);
  }
});

test("a game day starts at 4 AM on the server", () => {
  const before = Date.UTC(2026, 11, 22, 8, 59);
  assert.equal(gameDay(before, -5), "Mon");
  assert.equal(gameDay(before + 60_000, -5), "Tue");
  assert.equal(gameDay(before, 8), "Tue");
});
