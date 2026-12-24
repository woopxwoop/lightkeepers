/**
 * Rotation scripts against samples made by running them.
 *
 * Random scripts (branches, `while`, counted `for`, helper functions) are run
 * with random conditions. The sample always follows its script, so:
 *
 * - each pass of the outer `for` is found, at the time it really started.
 *
 * Every pass opens with an action used nowhere else, so there is only one
 * right answer.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/characters/rotation-script.fuzz.test.ts`.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type {
  RotationAction,
  RotationSampleEvent,
} from "../types/investment.ts";
import { matchScriptLoops } from "./rotation-script.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 2000);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);

const PARTY = ["Diluc", "Bennett", "Xingqiu", "Sucrose"];
type Act = [char: string, action: RotationAction];
/** Script text, and one run of it. */
type Code = { text: string; run: () => Act[] };

function randomScript(seed: number) {
  const rng = prng(seed);
  const helpers: string[] = [];
  // The first `for` outside a function is the rotation.
  let inSetup = true;

  const actions = (): Code => {
    const char = PARTY[1 + rng.int(3)]!;
    const acts: Act[] = [];
    const calls = Array.from({ length: 1 + rng.int(3) }, () => {
      const count = 1 + rng.int(3);
      const [call, action] = (
        [
          ["attack", "attack"],
          ["charge", "charge"],
          ["skill", "skill"],
          ["skill[hold=1]", "hold_skill"],
        ] as const
      )[rng.int(4)]!;
      for (let i = 0; i < count; i++) acts.push([char, action]);
      return count > 1 ? `${call}:${count}` : call;
    });
    return {
      text: `${char.toLowerCase()} ${calls.join(", ")};`,
      run: () => acts,
    };
  };
  const repeat = (code: Code, times: () => number) => () =>
    Array.from({ length: times() }, code.run).flat();

  const statement = (depth: number): Code => {
    const kind = depth > 0 ? rng.int(9) : 0;
    if (kind < 4) return actions();
    if (kind === 4) return { text: "wait(8);", run: () => [] };
    const then = block(depth - 1);
    if (kind === 5) {
      return {
        text: `if .sucrose.skill.ready { ${then.text} }`,
        run: () => (rng.int(2) ? then.run() : []),
      };
    }
    if (kind === 6) {
      const other = block(depth - 1);
      return {
        text: `if .bennett.energy >= 30 { ${then.text} } else { ${other.text} }`,
        run: () => (rng.int(2) ? then : other).run(),
      };
    }
    if (kind === 7) {
      return {
        text: `while !.xingqiu.burst.ready { ${then.text} }`,
        run: repeat(then, () => rng.int(4)),
      };
    }
    const n = 1 + rng.int(3);
    const run = repeat(then, () => n);
    if (rng.int(2) && !inSetup) {
      return { text: `for let j=0; j<${n}; j=j+1 { ${then.text} }`, run };
    }
    const name = `combo_${helpers.length}`;
    helpers.push(
      `fn ${name}(amt) { for let j = 0; j < amt; j = j + 1 { ${then.text} } }`,
    );
    return { text: `${name}(${n});`, run };
  };
  const block = (depth: number): Code => {
    const parts = Array.from({ length: 1 + rng.int(3) }, () =>
      statement(depth),
    );
    return {
      text: parts.map((p) => p.text).join("\n"),
      run: () => parts.flatMap((p) => p.run()),
    };
  };

  const setup = rng.int(2) ? block(1) : { text: "", run: () => [] };
  inSetup = false;
  const body = block(2);
  const passes = 3 + rng.int(3);

  const events: RotationSampleEvent[] = [];
  const add = ([char, action]: Act) =>
    events.push({ t: events.length / 2, char, action });
  setup.run().forEach(add);
  const starts = Array.from({ length: passes }, () => {
    const t = events.length / 2;
    add(["Diluc", "burst"]);
    body.run().forEach(add);
    return t;
  });
  const script = `${helpers.join("\n")}
active bennett;
${setup.text}
for let i=0; i<${passes}; i=i+1 {
diluc burst;
${body.text}
}`;
  return { script, events, starts };
}

it("finds every pass of a script the sample follows", () => {
  let failed = 0;
  for (const seed of SEEDS) {
    const { script, events, starts } = randomScript(seed);
    if (events.length < 4) continue;
    try {
      assert.deepEqual(
        matchScriptLoops(events, script, PARTY)?.starts,
        starts,
        `seed ${seed}\n${script}\n${events.map((e) => `${e.char} ${e.action}`).join(", ")}`,
      );
    } catch (error) {
      failed += 1;
      if (!process.env.FUZZ_COUNT) throw error;
    }
  }
  if (process.env.FUZZ_COUNT)
    console.log(`${failed} of ${SEEDS.length} failed`);
});
