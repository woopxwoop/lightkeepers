import type { Page } from "@playwright/test";
import type { Battles } from "../src/lib/boards/battle-summary";
import type { TheaterSeason, TheaterStage } from "../src/lib/types/theater";

type Win = Battles["wins"][number];
type Read = Battles["reads"][number];

/** Made-up battles. No real account's. Character ids are the e2e roster's. */
const TEAMS = [
  [2, 3, 7, 10],
  [1, 2, 6, 11],
  [5, 7, 8, 11],
  [4, 9, 10, 6],
  [2, 5, 11, 12],
  [3, 6, 9, 10],
];
const teamOf = (i: number) => TEAMS[i % TEAMS.length].toSorted((a, b) => a - b);

/** Spread over about 35 to 125 seconds, the same on every run. */
const secondsOf = (i: number) => 35 + ((i * 37) % 91);

export const battleWin = (row: Partial<Win>): Win => ({
  account: "u1",
  server: "os_usa",
  mode: "abyss",
  scheduleId: "126",
  difficulty: 0,
  stage: 433,
  part: 1,
  team: teamOf(0),
  travelerElement: "",
  result: 3,
  seconds: 40,
  ...row,
});

/** Both halves of each chamber, by its level id. */
export const abyssWins = (scheduleId: string, stages: number[]): Win[] =>
  stages.flatMap((stage) =>
    [1, 2].map((part) =>
      battleWin({
        scheduleId,
        stage,
        part,
        team: teamOf(stage + part * 2),
        seconds: secondsOf(stage * 2 + part),
      }),
    ),
  );

/** Acts, then Arcana by stage id. */
export const theaterWins = (
  scheduleId: string,
  difficulty: number,
  acts: number[],
  arcana: number[] = [],
): Win[] =>
  [...acts, ...arcana.map((stage) => -stage)].map((n, i) =>
    battleWin({
      mode: "theater",
      scheduleId,
      difficulty,
      stage: n > 0 ? 100 + n : -n,
      part: Math.max(0, n),
      team: teamOf(i + Number(scheduleId)),
      result: n > 0 && n % 5 ? 1 : 0,
      seconds: secondsOf(i + Number(scheduleId)),
    }),
  );

const theaterStage = (id: number, icon?: string): TheaterStage => ({
  id,
  boss: icon ? "Made-up boss" : null,
  elite: false,
  enemies: [{ name: "Made-up", icon: icon ?? "UI_MonsterIcon_Slime_Fire" }],
  hints: [],
});

/** November to January, with the stage ids `theaterWins` uses. */
export const THEATER_SEASONS: TheaterSeason[] = [
  [31, "2026-11-01", "2026-12-01"],
  [32, "2026-12-01", "2027-01-01"],
  [33, "2027-01-01", "2027-02-01"],
].map(([id, begins, ends]) => ({
  seasonId: Number(id),
  beginTime: `${begins} 04:00:00`,
  endTime: `${ends} 03:59:59`,
  elements: [],
  openers: [],
  guests: [],
  difficulties: [4, 5].map((difficulty) => ({
    difficulty,
    minLevel: 70,
    minAlternates: 4,
    maxAlternates: 6,
    acts: Array.from({ length: 10 }, (_, i) => ({
      act: i + 1,
      enemyLevel: 90,
      stages: [
        theaterStage(
          101 + i,
          {
            5: "UI_MonsterIcon_Snegurochka_Contessa_02",
            7: "UI_MonsterIcon_DragonCollar",
            9: "UI_MonsterIcon_Chimera_Manticore",
          }[i],
        ),
      ],
    })),
    arcana:
      difficulty === 5
        ? [
            "UI_MonsterIcon_Fatuus_Escadron_Wind",
            "UI_MonsterIcon_DragonCollar",
          ].map((icon, i) => ({
            enemyLevel: 100,
            stage: theaterStage(201 + i, icon),
            hazard: null,
          }))
        : [],
  })),
}));

/** The game's own record of a season, one time per fight won. */
export const stygianRead = (
  scheduleId: string,
  difficulty: number,
  seconds: number[],
): Read => ({
  account: "u1",
  server: "os_usa",
  scheduleId,
  kind: "stygian-v1",
  readAt: "2026-12-29T00:00:00.000Z",
  run: {
    difficulty,
    fights: seconds.map((s, i) => ({
      stage: i + 1,
      team: teamOf(Number(scheduleId) + i),
      travelerElement: "",
      seconds: s,
    })),
  },
});

/** The wins that came with a record. */
export const winsOf = ({ scheduleId, run }: Read): Win[] =>
  run!.fights.map((fight) =>
    battleWin({
      ...fight,
      mode: "stygian",
      scheduleId,
      difficulty: run!.difficulty,
      part: 0,
      result: null,
    }),
  );

const NEWEST = stygianRead("5269014", 6, [96, 112, 88]);

/** Everything saved in the newest season of each mode. */
export const COMPLETE: Battles = {
  wins: [
    ...winsOf(NEWEST),
    ...abyssWins("126", [433, 434, 435, 430, 431, 432]),
    ...theaterWins("32", 5, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], [201, 202]),
  ],
  reads: [NEWEST],
};

/** The app was closed for some of it, and hasn't read the Stygian record. */
export const PARTIAL: Battles = {
  wins: [
    ...winsOf(NEWEST),
    ...abyssWins("126", [433, 434, 430]),
    ...theaterWins("32", 5, [2, 5, 7], [201]),
  ],
  reads: [],
};

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Every Stygian season there has been, two Abyss and 24 Theater ones. */
const READS = range(5269001, 5269014).map((id) =>
  stygianRead(
    String(id),
    Math.min(6, 3 + Math.floor((id - 5269001) / 4)),
    // One season without a solo win in the last fight.
    range(1, id === 5269008 ? 2 : 3).map((n) => secondsOf(id + n * 5)),
  ),
);
export const LONG: Battles = {
  wins: [
    ...READS.flatMap(winsOf),
    ...[
      { stage: 1, difficulty: 6, seconds: 124 },
      { stage: 1, difficulty: 5, seconds: 131 },
      { stage: 3, difficulty: 6, seconds: 97 },
    ].map((row, i) =>
      battleWin({
        ...row,
        mode: "stygian",
        scheduleId: "5269014",
        part: 0,
        team: teamOf(3 + i),
        result: null,
      }),
    ),
    ...abyssWins("126", [433, 434, 435, 430, 431, 432]),
    ...abyssWins("127", [439, 440]),
    ...range(10, 33).flatMap((id) =>
      theaterWins(
        String(id),
        id < 18 ? 4 : 5,
        range(1, 10),
        id < 18 ? [] : [201, 202].slice(0, 1 + (id % 2)),
      ),
    ),
    ...theaterWins("33", 4, [2, 3]),
  ],
  reads: READS,
};

/** Answers the session and `/api/battles` for one signed-in player. */
export async function attachBattles(
  page: Page,
  battles: Battles,
  { user = "u1" as string | null, status = (): number => 200 } = {},
): Promise<void> {
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: user && {
        user: { id: user, name: "Test", email: "test@example.com" },
        session: { id: `s-${user}`, userId: user },
      },
    }),
  );
  await page.route("**/api/calculator-goals", (route) =>
    route.fulfill({ json: { account: user, rev: null, goals: null } }),
  );
  await page.route("**/api/audit-ignored", (route) =>
    route.fulfill({ status: 401, json: {} }),
  );
  await page.route("**/api/theater", (route) =>
    route.fulfill({ json: THEATER_SEASONS }),
  );
  await page.route("**/api/battles", (route) =>
    route.fulfill({ status: status(), json: { account: user, ...battles } }),
  );
}
