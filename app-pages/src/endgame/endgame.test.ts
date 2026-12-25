import assert from "node:assert/strict";
import { test } from "node:test";
import { Boards, standing, type Answer, type Difficulty, type Picks, type State } from "./endgame.ts";
import { random } from "../random.ts";

const PARTS = ["abyss", "stygian", "theater"] as const;

/** Each answer is marked with its question, so the test can tell them apart. */
const answerTo = (at: number, picks: Picks | null) =>
  Object.fromEntries([
    ["hasRoster", at % 2 === 0],
    ["characters", { [`c${at}`]: {} }],
    ...(picks ? [picks.mode] : PARTS).map((part) => [part, { meta: [`${at}`] }]),
  ]) as unknown as Answer;

const settled = () => new Promise((done) => setImmediate(done));

test("each part shows the latest question that was answered, in any order", async () => {
  let kept = 0;
  let dropped = 0;
  for (let seed = 0; seed < 1500; seed++) {
    const pick = random(seed);
    type Ask = { at: number; picks: Picks | null; gone: boolean; settle: (ok: boolean) => void };
    let asked = 0;
    let open: Ask[] = [];
    let state: State | undefined;
    const boards = new Boards(
      (picks) =>
        new Promise((yes, no) => {
          const at = ++asked;
          open.push({
            at,
            picks,
            gone: false,
            settle: (ok) => (ok ? yes(answerTo(at, picks)) : no(new Error("down"))),
          });
        }),
      (next) => (state = next),
    );
    let shown: Record<string, number> = {};
    /** The latest answer of all, and the failed pick with nothing newer to show. */
    let newest = 0;
    let stuck: { mode: "abyss" | "stygian"; at: number } | null = null;
    let last: { load?: { at: number; ok: boolean | null }; abyss?: number; stygian?: number } = {};
    const pending = (at: number | undefined) => open.some((ask) => ask.at === at);
    for (let i = 0; i < 25; i++) {
      const what = pick(8);
      if (what === 0) {
        boards.clear();
        for (const ask of open) ask.gone = true;
        [shown, last, newest, stuck] = [{}, {}, 0, null];
      } else if (what < 3) {
        void boards.load();
        last.load = { at: asked, ok: null };
        stuck = null;
      } else if (what < 5) {
        const mode = pick(2) ? "abyss" : "stygian";
        void boards.pick({ mode, pins: {} });
        last[mode] = asked;
        stuck = null;
      } else if (open.length) {
        const [ask] = open.splice(pick(open.length), 1) as [Ask];
        const ok = pick(4) > 0;
        ask.settle(ok);
        await settled();
        if (!ask.gone) {
          if (last.load?.at === ask.at) last.load.ok = ok;
          if (ok) newest = Math.max(newest, ask.at);
          const mode = ask.picks?.mode;
          if (!ok && mode && last[mode] === ask.at && ask.at > (shown[mode] ?? 0))
            stuck = { mode, at: ask.at };
          for (const part of ok ? (ask.picks ? [ask.picks.mode] : PARTS) : []) {
            if (ask.at > (shown[part] ?? 0)) {
              shown[part] = ask.at;
              kept++;
            } else dropped++;
          }
          if (stuck && (shown[stuck.mode] ?? 0) > stuck.at) stuck = null;
        }
      }
      if (!state) continue;
      for (const part of PARTS) {
        const data = state.data?.[part] as { meta: string[] } | null | undefined;
        assert.equal(data?.meta[0], shown[part]?.toString(), `seed ${seed}, step ${i}, ${part}`);
        if (shown[part]) assert.ok(state.data!.characters[`c${shown[part]}`], "characters");
      }
      if (newest) assert.equal(state.data!.hasRoster, newest % 2 === 0, "hasRoster");
      assert.equal(state.stuck, stuck?.mode ?? null, "stuck");
      assert.equal(state.loading, pending(last.load?.at), "loading");
      if (!state.loading) assert.equal(state.failed, last.load?.ok === false, "failed");
      for (const mode of ["abyss", "stygian"] as const)
        assert.equal(state.busy[mode], pending(last[mode]), `busy ${mode}`);
    }
  }
  assert.ok(kept > 1000 && dropped > 500, `${kept} kept, ${dropped} dropped`);
});

test("a pick that fails keeps the board and says which one", async () => {
  let ok = true;
  let state: State | undefined;
  const boards = new Boards(
    async (picks) => {
      const answer = ok ? answerTo(1, picks) : null;
      if (!picks) await settled();
      if (!answer) throw new Error("down");
      return answer;
    },
    (next) => (state = next),
  );
  await boards.load();
  const before = state!.data;
  ok = false;
  await boards.pick({ mode: "stygian", pins: { top: "a" } });
  assert.equal(state!.stuck, "stygian");
  assert.deepEqual(state!.data, before);
  ok = true;
  await boards.pick({ mode: "abyss", pins: {} });
  assert.equal(state!.stuck, null);

  // Reading everything again also clears it, but not for a pick made since.
  ok = false;
  await boards.pick({ mode: "abyss", pins: {} });
  ok = true;
  await boards.load();
  assert.equal(state!.stuck, null);
  const load = boards.load();
  ok = false;
  await boards.pick({ mode: "abyss", pins: {} });
  await load;
  assert.equal(state!.stuck, "abyss");
});

test("each difficulty says how far the cast is", () => {
  const difficulty = { count: 9, required: 14, missing: 5, friendFills: false } as Difficulty;
  assert.equal(standing(difficulty, true), "9/14");
  assert.equal(standing(difficulty, false), "14");
  assert.equal(standing({ ...difficulty, missing: 1, friendFills: true }, true), "+ friend");
  assert.equal(standing({ ...difficulty, missing: 0 }, true), "✓");
});
