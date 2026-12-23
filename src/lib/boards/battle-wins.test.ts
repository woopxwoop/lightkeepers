import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { abyssChamber } from "#lib/boards/abyss-seasons.js";
import {
  battleTeamsUpload,
  winsNotSaved,
  type BattleTeam,
} from "#lib/boards/battle-teams.js";
import { prng } from "#lib/testing/prng.js";
import type { TheaterSeason, TheaterStage } from "#lib/types/theater.js";

type Win = Record<string, unknown> & { team: number[] };
type Chamber = Record<string, unknown> & {
  halves: { half: number; team: number[]; seconds?: number }[];
};
type Upload = Record<string, unknown> & { theater: Win[]; abyss: Chamber[] };

/** The documented upload, which released companion apps keep sending. */
const example = () =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../../docs/sync-battle-records.v2-wins.example.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Upload;

const stage = (id: number): TheaterStage => ({
  id,
  boss: null,
  elite: false,
  enemies: [],
  hints: [],
});

/** Two acts and two Arcana Challenges of December's Lunar Mode. */
const SEASONS: TheaterSeason[] = [
  {
    seasonId: 32,
    beginTime: "2026-12-01 04:00:00",
    endTime: "2027-01-01 03:59:59",
    elements: [],
    openers: [],
    guests: [],
    difficulties: [
      {
        difficultyId: 134,
        difficulty: 5,
        minLevel: 70,
        minAlternates: 22,
        maxAlternates: 26,
        acts: [
          { act: 1, enemyLevel: 84, stages: [stage(943), stage(944)] },
          { act: 2, enemyLevel: 85, stages: [stage(946)] },
        ],
        arcana: [961, 962].map((id) => ({
          enemyLevel: 90,
          stage: stage(id),
          hazard: null,
        })),
      },
    ],
  },
];

const read = (upload: unknown) => battleTeamsUpload(upload, SEASONS);
const row = (t: BattleTeam) =>
  [
    t.mode,
    t.scheduleId,
    t.difficulty,
    t.stage,
    t.part,
    t.team.join("+"),
    t.result,
    t.seconds,
  ].join(" ");

it("reads the documented example", () => {
  const upload = read(example());
  assert.deepEqual(upload.teams.map(row), [
    "theater 32 5 943 1 10000032+10000089 1 74",
    "theater 32 5 961 0 10000025+10000046 0 98",
    "abyss 126 0 433 1 10000025+10000046 3 50",
    "abyss 126 0 433 2 10000032+10000089 3 61",
  ]);
  assert.deepEqual(upload.seasons, [
    { mode: "theater", scheduleId: "32", closes: null },
    { mode: "abyss", scheduleId: "126", closes: "2027-01-16T09:00:00.000Z" },
  ]);
  assert.deepEqual(winsNotSaved(upload, []), { theater: [], abyss: [] });
});

it("says which wins to send again", () => {
  const { theater, abyss } = example();
  const answer = read({
    ...example(),
    theater: [
      theater[0],
      { ...theater[0], scheduleId: 33 },
      { ...theater[0], difficultyId: 135 },
      { ...theater[0], stageId: 999 },
      // A stage of another act, and an Arcana Challenge's among the acts.
      { ...theater[0], act: 2 },
      { ...theater[0], stageId: 961 },
      // An act's stage without its act.
      { ...theater[0], act: undefined },
      theater[1],
    ],
    abyss: [{ ...abyss[0], floorId: 1999 }, abyss[0]],
  });
  assert.deepEqual(winsNotSaved(answer, []), {
    theater: [1, 2, 3, 4, 5, 6],
    abyss: [0],
  });
  assert.equal(answer.teams.length, 4);
  assert.deepEqual(winsNotSaved(answer, [10000032]), {
    theater: [0, 1, 2, 3, 4, 5, 6],
    abyss: [0, 1],
  });
});

it("keeps every Theater win for later without the season file's ids", () => {
  const old = JSON.parse(
    JSON.stringify(SEASONS, (key, value) =>
      key === "id" || key === "difficultyId" ? undefined : value,
    ),
  ) as TheaterSeason[];
  for (const seasons of [[], old]) {
    const upload = battleTeamsUpload(example(), seasons);
    assert.deepEqual(winsNotSaved(upload, []).theater, [0, 1]);
    assert.ok(upload.teams.every((t) => t.mode === "abyss"));
  }
});

it("tells floors 9 and 10 apart by when they were won", () => {
  const won = (floorId: number, wonAt: string) =>
    abyssChamber({ floorId, chamber: 2, wonAt, server: "os_usa" });
  // The season changes at 04:00 server time, 09:00 UTC in America.
  const before = "2027-01-16T08:59:59.000Z";
  const after = "2027-01-16T09:00:00.000Z";
  assert.equal(won(1134, before)?.scheduleId, "126");
  assert.equal(won(1134, after)?.scheduleId, "127");
  assert.equal(won(1135, before)?.stage, 404);
  assert.equal(won(1134, "2027-02-16T09:00:00.000Z"), undefined);
  // Floors 11 and 12 say it themselves, whatever the clock.
  assert.equal(won(1145, "2020-01-01T00:00:00.000Z")?.scheduleId, "126");
  assert.equal(won(1147, before)?.stage, 440);
});

it("refuses what the game can't send", () => {
  const refused = (change: (upload: Upload) => void) => {
    const upload = example();
    change(upload);
    assert.throws(() => read(upload));
  };
  const theater = (values: object) =>
    refused((u) => Object.assign(u.theater[0]!, values));
  const abyss = (values: object) =>
    refused((u) => Object.assign(u.abyss[0]!, values));
  theater({ stella: 1 });
  theater({ act: 0 });
  theater({ act: 21 });
  theater({ stageId: "943" });
  theater({ difficultyId: undefined });
  theater({ team: [] });
  theater({ team: [10000032, 10000032] });
  theater({ seconds: 0 });
  abyss({ chamber: 4 });
  abyss({ stars: 4 });
  abyss({ stars: -1 });
  abyss({ wonAt: "later" });
  abyss({ halves: [] });
  refused((u) => (u.abyss[0]!.halves[1]!.half = 1));
  refused((u) => (u.abyss[0]!.halves[1]!.half = 3));
  // Nobody can be in both halves.
  refused((u) => (u.abyss[0]!.halves[1]!.team = [10000046]));
  const { theater: _, abyss: __, ...empty } = example();
  assert.throws(() => read(empty));
});

it("keeps each team's best result and fastest time, and forgets no win, whatever the order (random)", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const { int } = prng(seed);
    const pick = <T>(list: T[]) => list[int(list.length)]!;
    const shuffled = <T>(list: T[]) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    };
    const time = () => (int(4) ? 1 + int(9) : undefined);
    // Few choices of each, so repeats are common.
    const theater = Array.from({ length: int(12) }, () => ({
      scheduleId: pick([32, 32, 32, 33]),
      difficultyId: 134,
      ...pick<{ stageId: number; act?: number }>([
        { stageId: 943, act: 1 },
        { stageId: 946, act: 2 },
        { stageId: 961 },
        { stageId: 943, act: 2 },
      ]),
      stella: int(2) === 1,
      seconds: time(),
      team: shuffled([11, 12, 13]).slice(0, 1 + int(2)),
    }));
    const abyss = Array.from({ length: int(8) }, () => {
      const team = shuffled([11, 12, 13, 14]);
      return {
        floorId: pick([1134, 1145, 1999]),
        chamber: 1 + int(2),
        stars: int(4),
        wonAt: pick(["2026-12-20T00:00:00Z", "2027-01-20T00:00:00Z"]),
        halves: shuffled([
          { half: 1, team: team.slice(0, 2), seconds: time() },
          { half: 2, team: team.slice(2, 3 + int(2)), seconds: time() },
        ]),
      };
    });

    // The slow way: list every fight, then take the best of each group.
    const fights: { key: string; result: number; seconds?: number }[] = [];
    const lost = { theater: [] as number[], abyss: [] as number[] };
    const names = (team: number[]) => [...team].sort().join("+");
    for (const [index, f] of theater.entries()) {
      const wrongAct = f.stageId === 943 && f.act === 2;
      if (wrongAct || f.scheduleId === 33) {
        lost.theater.push(index);
        continue;
      }
      fights.push({
        key: `theater 32 5 ${f.stageId} ${f.act ?? 0} ${names(f.team)}`,
        result: Number(f.stella),
        seconds: f.seconds,
      });
    }
    for (const [index, c] of abyss.entries()) {
      if (c.floorId === 1999) {
        lost.abyss.push(index);
        continue;
      }
      const shared = c.floorId === 1134;
      const season = shared && c.wonAt.startsWith("2027") ? 127 : 126;
      const level = (shared ? 399 : 432) + c.chamber;
      for (const { half, team, seconds } of c.halves)
        fights.push({
          key: `abyss ${season} 0 ${level} ${half} ${names(team)}`,
          result: c.stars,
          seconds,
        });
    }
    const expected = [...new Set(fights.map((f) => f.key))]
      .map((key) => {
        const same = fights.filter((f) => f.key === key);
        const times = same.flatMap((f) => f.seconds ?? []);
        const fastest = times.length ? Math.min(...times) : "";
        return `${key} ${Math.max(...same.map((f) => f.result))} ${fastest}`;
      })
      .sort();

    const upload = { ...example(), theater, abyss };
    const answer = read(upload);
    assert.deepEqual(answer.teams.map(row).sort(), expected, `seed ${seed}`);
    assert.deepEqual(winsNotSaved(answer, []), lost, `seed ${seed}`);
    const again = read({
      ...upload,
      theater: shuffled([...theater, ...theater]),
      abyss: shuffled([...abyss, ...abyss]),
    });
    assert.deepEqual(
      again.teams.map(row).sort(),
      expected,
      `seed ${seed}, sent twice and shuffled`,
    );
  }
});
