import assert from "node:assert/strict";
import { it } from "node:test";
import { abyssFloors, abyssSeasonIds } from "#lib/boards/abyss-seasons.js";
import {
  abyssFights,
  stygianFields,
  theaterFights,
  type Fight,
} from "#lib/boards/battle-fights.js";
import type { ServerBattles } from "#lib/boards/battle-history.js";
import type { Battles } from "#lib/boards/battle-summary.js";
import { prng } from "#lib/testing/prng.js";
import type { TheaterSeason, TheaterStage } from "#lib/types/theater.js";

const runs = Number(process.env.FUZZ_RUNS ?? 300);
const account = "a";

type Win = Battles["wins"][number];
type Read = Battles["reads"][number];

const win = (row: Partial<Win>): Win => ({
  account,
  server: "os_usa",
  mode: "abyss",
  scheduleId: "126",
  difficulty: 0,
  stage: 433,
  part: 1,
  team: [1, 2, 3, 4],
  travelerElement: "",
  result: 3,
  seconds: 40,
  ...row,
});

const stage = (id: number, icon: string | null): TheaterStage => ({
  id,
  boss: icon && "Boss",
  elite: false,
  enemies: [{ name: "x", icon: icon ?? "slime" }],
  hints: [],
});
/** Season 32: ten acts, with bosses in 6, 8 and 10. Arcana 202 comes first. */
const theaterSeason = {
  seasonId: 32,
  difficulties: [4, 5].map((difficulty) => ({
    difficulty,
    acts: Array.from({ length: 10 }, (_, i) => ({
      act: i + 1,
      enemyLevel: 90,
      stages: [stage(101 + i, [5, 7, 9].includes(i) ? `boss${i + 1}` : null)],
    })),
    arcana:
      difficulty === 5
        ? [202, 201].map((id) => ({
            enemyLevel: 100,
            stage: stage(id, `arcana${id}`),
            hazard: null,
          }))
        : [],
  })),
} as Partial<TheaterSeason> as TheaterSeason;

const saved = (
  wins: Win[],
  reads: Read[] = [],
  theaterSeasons = [theaterSeason],
): ServerBattles => ({
  server: "os_usa",
  battles: { wins, reads },
  theaterSeasons,
});

const act = (part: number, row: Partial<Win> = {}) =>
  win({
    mode: "theater",
    scheduleId: "32",
    difficulty: 5,
    part,
    stage: 100 + part,
    result: 1,
    ...row,
  });
const arcana = (id: number, row: Partial<Win> = {}) =>
  act(0, { stage: id, result: 0, ...row });
const labels = (fights: Fight[]) => fights.map((f) => f.label);

/** Random wins as the database keeps them: a team is there once per stage. */
function randomWins(int: (n: number) => number): Win[] {
  const all = new Map<string, Win>();
  for (let n = int(40); n > 0; n--) {
    const mode = (["stygian", "abyss", "theater"] as const)[int(3)]!;
    const part =
      mode === "abyss" ? 1 + int(2) : mode === "theater" ? int(11) : 0;
    const row = win({
      mode,
      server: ["os_usa", "os_asia"][int(2)]!,
      scheduleId: {
        stygian: ["5269014", "5269013"],
        abyss: ["126", "127"],
        theater: ["32", "20"],
      }[mode][int(2)]!,
      difficulty: mode === "abyss" ? 0 : 4 + int(2),
      stage:
        mode === "stygian"
          ? 1 + int(3)
          : mode === "theater"
            ? part
              ? 100 + part
              : 201 + int(2)
            : [400, 403, 430, 433, 436, 439][int(6)]! + int(3),
      part,
      team: [
        [1, 2, 3, 4],
        [1, 2, 3],
        [5, 6, 7, 8],
      ][int(3)]!,
      travelerElement: ["", "Pyro"][int(2)]!,
      result: mode === "stygian" ? null : int(mode === "abyss" ? 4 : 2),
      seconds: int(5) ? 30 + int(6) : null,
    });
    const { result: _r, seconds: _s, ...same } = row;
    all.set(JSON.stringify(same), row);
  }
  return [...all.values()];
}

const shuffled = <T>(list: T[], int: (n: number) => number) =>
  list
    .map((row) => ({ row, at: int(1e9) }))
    .sort((a, b) => a.at - b.at)
    .map(({ row }) => row);
const time = (w: { seconds: number | null }) => w.seconds ?? Infinity;
const own = (wins: Win[], mode: string, scheduleId: string) =>
  wins.filter(
    (w) =>
      w.server === "os_usa" && w.mode === mode && w.scheduleId === scheduleId,
  );
/** What a page shows of a win, to compare lists of them. */
const shown = (list: Pick<Win, "team" | "seconds">[]) =>
  list.map((w) => `${w.team} ${w.seconds}`).sort();

it("shows every saved Stygian and Theater win once, whatever their order", () => {
  const { int } = prng(911);
  for (let i = 0; i < runs; i++) {
    const wins = randomWins(int);
    for (const id of ["5269014", "5269013"]) {
      const fields = stygianFields(id, account, saved(wins));
      const mine = own(wins, "stygian", id);
      const hardest = Math.max(...mine.map((w) => w.difficulty));
      fields.forEach((field, n) => {
        const here = mine.filter((w) => w.stage === n + 1);
        const all = [...(field.win ? [field.win] : []), ...field.others];
        assert.deepEqual(shown(all), shown(here));
        assert.equal(new Set(all.map((f) => f.key)).size, all.length);
        const top = here.filter((w) => w.difficulty === hardest);
        assert.equal(!!field.win, top.length > 0);
        if (field.win)
          assert.equal(time(field.win), Math.min(...top.map(time)));
      });
      assert.deepEqual(
        stygianFields(id, account, saved(shuffled(wins, int))),
        fields,
      );
    }
    for (const id of ["32", "20"]) {
      const fights = theaterFights(id, saved(wins));
      const mine = own(wins, "theater", id);
      const all = [...fights.top, ...fights.rest];
      assert.deepEqual(shown(all), shown(mine));
      assert.equal(new Set(all.map((f) => f.key)).size, all.length);
      assert.equal(fights.top.length > 0, mine.length > 0);
      assert.ok(fights.top.length <= 3);
      assert.ok(fights.top.every((f) => f.difficulty === null));
      assert.deepEqual(theaterFights(id, saved(shuffled(wins, int))), fights);
    }
  }
});

it("shows each Abyss half's best team: most stars, then fastest", () => {
  const { int } = prng(912);
  for (let i = 0; i < runs; i++) {
    const wins = randomWins(int);
    for (const id of abyssSeasonIds) {
      const mine = own(wins, "abyss", id);
      const floors = abyssFights(id, saved(wins));
      assert.equal(floors[0]!.floor, 12);
      const stages = abyssFloors(id);
      for (const { floor, stages: ids } of stages)
        if (mine.some((w) => ids.includes(w.stage)))
          assert.ok(floors.some((f) => f.floor === floor));
      for (const { floor, chambers } of floors)
        chambers.forEach((chamber, n) => {
          const id = stages.find((f) => f.floor === floor)!.stages[n];
          const here = mine.filter((w) => w.stage === id);
          assert.equal(
            chamber.stars,
            here.length ? Math.max(...here.map((w) => w.result!)) : null,
          );
          chamber.halves.forEach((half, h) => {
            const teams = here.filter((w) => w.part === h + 1);
            assert.equal(!!half, teams.length > 0);
            if (!half) return;
            const most = Math.max(...teams.map((w) => w.result!));
            const best = teams.filter((w) => w.result === most);
            assert.equal(time(half), Math.min(...best.map(time)));
          });
        });
    }
  }
});

it("knows which level ids belong to each Abyss floor", () => {
  assert.deepEqual(abyssFloors("126"), [
    { floor: 12, stages: [433, 434, 435] },
    { floor: 11, stages: [430, 431, 432] },
    { floor: 10, stages: [403, 404, 405] },
    { floor: 9, stages: [400, 401, 402] },
  ]);
  assert.deepEqual(abyssFloors("1"), []);
});

it("takes a Stygian run from the game's record, not the best saved wins", () => {
  const fight = (n: number, seconds: number) => ({
    stage: n,
    team: [1, 2, 3, 4],
    travelerElement: "",
    seconds,
  });
  const read = (readAt: string, seconds: number): Read => ({
    account,
    server: "os_usa",
    scheduleId: "5269014",
    kind: "stygian-v1",
    readAt,
    run: { difficulty: 5, fights: [fight(1, seconds), fight(2, 80)] },
  });
  const stygian = (row: Partial<Win>) =>
    win({
      mode: "stygian",
      scheduleId: "5269014",
      part: 0,
      result: null,
      difficulty: 5,
      stage: 1,
      ...row,
    });
  const wins = [
    stygian({ seconds: 70 }),
    stygian({ team: [5, 6, 7, 8], seconds: 50 }),
    stygian({ team: [5, 6, 7, 8], seconds: 45, difficulty: 6 }),
    stygian({ stage: 3, difficulty: 4 }),
  ];
  const reads = [
    read("2026-12-20T00:00:00Z", 99),
    read("2026-12-21T00:00:00Z", 70),
  ];
  const [first, second, third] = stygianFields(
    "5269014",
    account,
    saved(wins, reads),
  );
  assert.equal(first!.win!.seconds, 70);
  assert.deepEqual(
    first!.others.map((f) => [f.seconds, f.difficulty]),
    [
      [45, "Dire"],
      [50, null],
    ],
  );
  assert.equal(second!.win!.seconds, 80);
  // Won only on another difficulty.
  assert.equal(third!.win, null);
  assert.deepEqual(
    third!.others.map((f) => f.difficulty),
    ["Menacing"],
  );
});

it("puts the last Theater act and the Arcana first", () => {
  const all = [...Array(10)].map((_, i) => act(i + 1));
  const { top, rest } = theaterFights(
    "32",
    saved([...all, arcana(201), arcana(202), act(3, { difficulty: 4 })]),
  );
  // Arcana in the season file's order.
  assert.deepEqual(labels(top), ["Act 10", "Arcana 1", "Arcana 2"]);
  assert.deepEqual(
    top.map((f) => f.icon),
    ["boss10", "arcana202", "arcana201"],
  );
  assert.deepEqual(
    top.map((f) => f.stella),
    [true, null, null],
  );
  assert.deepEqual(labels(rest), [
    ...Array.from({ length: 9 }, (_, i) => `Act ${i + 1}`),
    "Act 3",
  ]);
  assert.deepEqual(rest.at(-1)!.difficulty, "Visionary");
});

it("shows the last boss acts when no Arcana was won", () => {
  const all = [...Array(10)].map((_, i) => act(i + 1, { difficulty: 4 }));
  assert.deepEqual(labels(theaterFights("32", saved(all)).top), [
    "Act 6",
    "Act 8",
    "Act 10",
  ]);
  // The last act even when it had no boss.
  assert.deepEqual(labels(theaterFights("32", saved(all.slice(0, 7))).top), [
    "Act 6",
    "Act 7",
  ]);
  // Bosses aren't known without the season's file.
  const { top } = theaterFights("32", saved(all, [], []));
  assert.deepEqual(labels(top), ["Act 8", "Act 9", "Act 10"]);
  assert.deepEqual(
    top.map((f) => f.icon),
    [null, null, null],
  );
});

it("numbers an Arcana only when the season's order is known", () => {
  const { top } = theaterFights("32", saved([arcana(202)], [], []));
  assert.deepEqual(labels(top), ["Arcana"]);
});

it("tells teams apart that differ only in the Traveler's element", () => {
  const wins = ["Pyro", "Dendro"].map((travelerElement) =>
    act(10, { team: [10000005, 1, 2, 3], travelerElement }),
  );
  const { top, rest } = theaterFights("32", saved(wins));
  assert.deepEqual([...top, ...rest].map((f) => f.travelerElement).sort(), [
    "Dendro",
    "Pyro",
  ]);
});
