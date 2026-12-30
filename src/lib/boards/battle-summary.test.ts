import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  abyssSummary,
  theaterSummary,
  stygianSummary,
  historicalTotals,
  type BattleWin,
  type MenuRead,
} from "./battle-summary.js";
import { e2eTheaterSeasons } from "#lib/e2e/fixtures.js";

const scope = { account: "a", server: "os_usa", scheduleId: "126" };
const other = [{ account: "b" }, { server: "os_asia" }, { scheduleId: "127" }];
const runs = Number(process.env.FUZZ_RUNS ?? 300);
it("counts each floor 12 chamber's best clear, including zero", () => {
  const { int } = prng(193);
  for (let i = 0; i < runs; i++) {
    const rows: BattleWin[] = Array.from({ length: 1 + int(15) }, () => ({
      ...scope,
      mode: "abyss",
      stage: 430 + int(6),
      part: 1 + int(2),
      difficulty: 0,
      result: i % 2 ? int(4) : 3,
    }));
    const result = abyssSummary(scope, rows);
    const expected = [433, 434, 435].map(
      (stage) =>
        rows
          .filter((r) => r.stage === stage)
          .map((r) => r.result!)
          .sort((a, b) => b - a)[0] ?? null,
    );
    assert.deepEqual(result.chambers, expected);
    const value = expected.reduce<number>((a, b) => a + (b ?? 0), 0);
    assert.deepEqual(result.stars, { value, total: 9, plus: value < 9 });
    const less = abyssSummary(scope, rows.slice(1)).stars;
    assert.ok(less.value <= value && (!result.stars.plus || less.plus));
    const noise = other.map((change) => ({
      ...rows[0]!,
      stage: 433,
      result: 3,
      ...change,
    }));
    assert.deepEqual(
      abyssSummary(scope, [...noise, ...rows, ...rows].reverse()),
      result,
    );
  }
});

it("uses the highest difficulty, highest act and distinct Arcana independently", () => {
  const { int } = prng(194);
  const key = { ...scope, scheduleId: "32" };
  for (let i = 0; i < runs; i++) {
    const rows: BattleWin[] = Array.from({ length: 1 + int(10) }, () => ({
      ...key,
      mode: "theater",
      stage: 1 + int(2),
      part: int(3) ? 1 + int(10) : 0,
      difficulty: 5,
      result: 1,
    }));
    const summary = (wins: BattleWin[]) => theaterSummary(key, wins, []);
    const acts = rows.map((r) => r.part).sort((a, b) => b - a)[0]!;
    const arcana = [1, 2].filter((stage) =>
      rows.some((r) => !r.part && r.stage === stage),
    ).length;
    const result = summary(rows)!;
    assert.deepEqual(result, {
      difficulty: 5,
      acts: acts ? { value: acts, total: 10, plus: acts < 10 } : null,
      arcana: arcana ? { value: arcana, total: 2, plus: arcana < 2 } : null,
    });
    const less = summary(rows.slice(1));
    for (const k of ["acts", "arcana"] as const) {
      assert.ok((less?.[k]?.value ?? 0) <= (result[k]?.value ?? 0));
      if (result[k]?.plus) assert.ok(less?.[k]?.plus ?? true);
    }
    assert.deepEqual(
      summary([...rows, { ...rows[0]!, part: 0 }])?.acts,
      result.acts,
    );
    const extra = { ...rows[0]!, part: 10 };
    assert.deepEqual(
      summary(
        [
          ...rows,
          ...rows,
          { ...extra, difficulty: 4 },
          ...other.map((change) => ({ ...extra, ...change })),
        ].reverse(),
      ),
      result,
    );
  }
});

it("never combines Stygian reads or fills missing times", () => {
  const { int } = prng(195);
  for (let i = 0; i < runs; i++) {
    const read = (n: number): MenuRead => ({
      ...scope,
      readAt: new Date(n).toISOString(),
      run: {
        difficulty: 5,
        fights: [1, 2, 3]
          .map((stage) => ({
            stage,
            seconds: n === 2 && !int(4) ? null : 1 + int(90),
          }))
          .slice(0, n === 2 ? 1 + int(3) : 3),
      },
    });
    const last = read(2);
    const times = last.run!.fights.map((f) => f.seconds);
    const seconds =
      times.length === 3 && times.every((n) => n !== null)
        ? times[0]! + times[1]! + times[2]!
        : null;
    const rows = [
      read(1),
      last,
      ...other.map((change) => ({ ...read(3), ...change })),
    ];
    const result = stygianSummary(scope, rows)!;
    assert.equal(result.seconds, seconds);
    assert.equal(result.fights.plus, seconds === null);
    assert.deepEqual(
      stygianSummary(scope, [...rows, ...rows].reverse()),
      result,
    );
    assert.equal(
      stygianSummary(scope, [...rows, { ...read(4), run: null }]),
      null,
    );
  }
});

it("matches the published totals and prefers the supplied season file", () => {
  // theater-seasons.json, seasons 31 through 33
  for (const id of [31, 32, 33])
    for (const [difficulty, acts, arcana] of [
      [1, 3, 0],
      [2, 6, 0],
      [3, 8, 0],
      [4, 10, 0],
      [5, 10, 2],
    ] as const)
      assert.deepEqual(historicalTotals(id, difficulty), { acts, arcana });
  for (const [id, d] of [
    [4, 4],
    [17, 5],
    [34, 5],
    [32, 6],
  ] as const)
    assert.equal(historicalTotals(id, d), null);
  const seasons = e2eTheaterSeasons(new Date());
  const season = seasons[0]!,
    level = season.difficulties[0]!;
  const key = { ...scope, scheduleId: String(season.seasonId) };
  assert.equal(
    theaterSummary(
      key,
      [
        {
          ...key,
          mode: "theater",
          difficulty: level.difficulty,
          stage: 1,
          part: 1,
          result: 0,
        },
      ],
      seasons,
    )?.acts?.total,
    level.acts.length,
  );
});
