/**
 * Rule: an import moves a weapon goal to the levels of the player's copy, and
 * only when it is certain which copy the goal means. Otherwise the goal stays
 * exactly as it was. No goal ever goes down, and the same import again changes
 * nothing.
 *
 * Certain means: one copy, no second goal for the same levels, and not a goal
 * from level 1 beside a copy that is level 90 already.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test <this file>`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type { WeaponCalculatorGoal } from "../types/calculator-goals.ts";
import { createCharacterGoal, createWeaponGoal } from "./calculator-goals.ts";
import { goalsAfterRoster } from "./goals-from-roster.ts";

const CATALOG = [
  { id: 1, name: "Wolf's Gravestone" },
  { id: 2, name: "The Catch" },
  { id: 3, name: "Favonius Sword" },
];
/** Producers differ in case and in how they treat an apostrophe. */
const KEYS: Record<number, string[]> = {
  1: ["WolfsGravestone", "WolfSGravestone"],
  2: ["TheCatch", "thecatch"],
  3: ["FavoniusSword"],
};
const STEPS = [
  [1, 0],
  [20, 0],
  [20, 1],
  [50, 2],
  [70, 4],
  [80, 5],
  [80, 6],
  [90, 6],
] as const;

const level = ([level, ascension]: readonly [number, number]) => ({
  level,
  ascension,
});

/** Every step between start and target, one by one. */
const stepsOf = ({ start, target: saved }: WeaponCalculatorGoal) => {
  // The planner reads a target level below the start as the start's level.
  const target = { ...saved, level: Math.max(saved.level, start.level) };
  const steps = STEPS.map(([level, ascension]) => `${level}/${ascension}`);
  return steps.slice(
    steps.indexOf(`${start.level}/${start.ascension}`),
    steps.indexOf(`${target.level}/${target.ascension}`),
  );
};

const seeds = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: 3000 }, (_, i) => i + 1);

it("moves a weapon goal only for a copy that must be its own", () => {
  const seen = { moved: 0, copies: 0, shared: 0, second: 0, below: 0 };
  for (const seed of seeds) {
    const { int } = prng(seed);
    const bag = Array.from({ length: int(4) }, () => {
      const keys = [...KEYS[1 + int(3)]!, "DullBlade"];
      return {
        key: keys[int(keys.length)]!,
        ...level(STEPS[int(3) ? int(8) : 7]!),
      };
    });
    const goals = Array.from({ length: 1 + int(4) }, (_, i) => {
      const from = int(3) ? int(8) : 0;
      const to = from + int(8 - from);
      const target = level(STEPS[to]!);
      // Only an ascension to raise: a save may still name a lower level.
      if (to > from && target.level === STEPS[from]![0] && int(2)) {
        target.level = 1;
        seen.below++;
      }
      return createWeaponGoal(1 + int(4), {
        id: `g${i}`,
        start: level(STEPS[from]!),
        target,
        ...(int(2) === 0 && { starred: true as const }),
      });
    });
    const other = createCharacterGoal("Bennett", { id: "c" });
    const before = {
      version: 1 as const,
      goals: [...goals, other],
      selectedId: null,
    };
    const frozen = structuredClone(before);
    const weapons = { bag, catalog: CATALOG };
    const after = goalsAfterRoster(before, [], weapons);
    assert.deepEqual(before, frozen);

    const expected = goals.map((goal) => {
      const copies = bag.filter((w) => KEYS[goal.weapon_id]?.includes(w.key));
      if (copies.length > 1) seen.copies++;
      if (copies.length !== 1) return goal;
      const copy = copies[0]!;
      const mine = stepsOf(goal);
      const shared = goals.some(
        (g) =>
          g !== goal &&
          g.weapon_id === goal.weapon_id &&
          stepsOf(g).some((at) => mine.includes(at)),
      );
      if (shared) seen.shared++;
      if (shared) return goal;
      const { start, target } = goal;
      if (copy.level === 90 && start.level === 1 && start.ascension === 0) {
        seen.second++;
        return goal;
      }
      const max = (a: typeof start, b: typeof start) => ({
        level: a.level > b.level ? a.level : b.level,
        ascension: a.ascension > b.ascension ? a.ascension : b.ascension,
      });
      const next = max(start, copy);
      if (next.level === start.level && next.ascension === start.ascension)
        return goal;
      if (next.level > start.level) seen.moved++;
      return { ...goal, start: next, target: max(next, target) };
    });
    assert.deepEqual(after.goals, [...expected, other], `seed ${seed}`);

    assert.equal(goalsAfterRoster(after, [], weapons), after, `seed ${seed}`);
    const mixed = {
      bag: [...bag].reverse(),
      catalog: [...CATALOG].reverse(),
    };
    assert.deepEqual(goalsAfterRoster(before, [], mixed), after);
    assert.equal(goalsAfterRoster(before, [], null), before);
    assert.equal(
      goalsAfterRoster(before, [], { bag, catalog: [] }),
      before,
      "unknown weapons stay",
    );
  }
  if (seeds.length > 1)
    for (const [what, times] of Object.entries(seen))
      assert.ok(times > 100, `${what} was reached only ${times} times`);
});
