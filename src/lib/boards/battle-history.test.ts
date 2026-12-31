import assert from "node:assert/strict";
import { it } from "node:test";
import {
  mayMissWins,
  modeCards,
  savedServers,
  seasonSummaries,
  type ServerBattles,
} from "#lib/boards/battle-history.js";
import type { Battles } from "#lib/boards/battle-summary.js";
import {
  stygianSeason,
  stygianSeasonIds,
} from "#lib/boards/stygian-seasons.js";
import { e2eTheaterSeasons } from "#lib/e2e/fixtures.js";
import { prng } from "#lib/testing/prng.js";

const runs = Number(process.env.FUZZ_RUNS ?? 300);
const account = "a";
const NOW = new Date("2026-12-30T12:00:00Z");
const theaterSeasons = e2eTheaterSeasons(new Date(2026, 11, 15));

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
const read = (
  scheduleId: string,
  seconds: (number | null)[],
  row: Partial<Read> = {},
): Read => ({
  account,
  server: "os_usa",
  scheduleId,
  kind: "stygian-v1",
  readAt: "2026-12-29T00:00:00.000Z",
  run: {
    difficulty: 6,
    fights: seconds.map((s, i) => ({
      stage: i + 1,
      team: [1, 2, 3, 4],
      travelerElement: "",
      seconds: s,
    })),
  },
  ...row,
});
const saved = (battles: Partial<Battles>): ServerBattles => ({
  server: "os_usa",
  battles: { wins: [], reads: [], ...battles },
  theaterSeasons,
});
const cards = (battles: Partial<Battles>, now = NOW) =>
  Object.fromEntries(
    modeCards(account, saved(battles), now).map((card) => [card.mode, card]),
  );
const clears = (scheduleId: string, first: number) =>
  [0, 1, 2].map((i) => win({ scheduleId, stage: first + i }));

it("knows every Stygian season's version, dates and three bosses", () => {
  let closes: string | undefined;
  for (const id of stygianSeasonIds) {
    const season = stygianSeason(id, "os_usa")!;
    assert.match(season.version, /^\d\.\d$/);
    assert.equal(new Set(season.bosses.map((b) => b.icon)).size, 3);
    assert.ok(season.bosses.every((b) => b.name));
    if (closes) assert.equal(season.opens, closes);
    assert.ok(season.closes > season.opens);
    closes = season.closes;
  }
  assert.equal(stygianSeason("toString", "os_usa"), undefined);
});

it("lists each saved season once, newest first, from one server only", () => {
  const { int } = prng(301);
  for (let i = 0; i < runs; i++) {
    const wins = Array.from({ length: int(25) }, () =>
      win({
        server: int(3) ? "os_usa" : "os_asia",
        mode: (["abyss", "theater", "stygian"] as const)[int(3)],
        scheduleId: String(9 + int(5)),
        difficulty: 1 + int(5),
        part: int(4),
        stage: 1 + int(5),
      }),
    );
    for (const mode of ["abyss", "theater", "stygian"] as const) {
      const mine = wins.filter((w) => w.server === "os_usa");
      const expected = [13, 12, 11, 10, 9]
        .map(String)
        .filter((id) =>
          mine.some((w) => w.mode === mode && w.scheduleId === id),
        );
      const all = seasonSummaries(mode, account, saved({ wins }));
      assert.deepEqual(
        all.map((s) => s.scheduleId),
        expected,
      );
      const again = saved({ wins: [...mine, ...mine].reverse() });
      assert.deepEqual(seasonSummaries(mode, account, again), all);
    }
  }
});

it("shows complete results without a plus, and when the season ends", () => {
  const { abyss, stygian, theater } = cards({
    wins: [
      ...clears("126", 433),
      ...[1, 2, 3].map((part) =>
        win({ mode: "theater", scheduleId: "32", difficulty: 5, part }),
      ),
    ],
    reads: [read("5269014", [96, 112, 88])],
  });
  assert.deepEqual(abyss!.season!.result, {
    kind: "stars",
    value: 9,
    total: 9,
    plus: false,
  });
  assert.equal(abyss!.season!.title, "December 2026");
  assert.match(abyss!.note!, /^Ends Jan 1[56]$/);
  assert.deepEqual(stygian!.season!.result, { kind: "time", seconds: 296 });
  assert.equal(stygian!.season!.title, "v7.3");
  assert.equal(stygian!.season!.difficulty, "Dire");
  assert.match(stygian!.note!, /^Ends Feb [34]$/);
  assert.equal(theater!.season!.title, "December 2026");
  assert.equal(theater!.season!.difficulty, "Lunar");
  assert.deepEqual(theater!.season!.result, {
    kind: "acts",
    value: 3,
    total: 3,
    plus: false,
  });
  assert.equal(theater!.season!.arcana, null);
});

it("says when wins may be missing, and never guesses a Stygian time", () => {
  const some = cards({
    wins: [
      win({}),
      win({ mode: "theater", scheduleId: "32", difficulty: 5, part: 2 }),
      win({ mode: "stygian", scheduleId: "5269014", difficulty: 5, stage: 1 }),
      win({ mode: "stygian", scheduleId: "5269014", difficulty: 6, stage: 2 }),
    ],
  });
  assert.equal(some.abyss!.note, "Some wins may be missing");
  assert.equal(some.theater!.note, "Some wins may be missing");
  assert.equal(some.stygian!.note, "Open Stygian in the game");
  assert.equal(some.stygian!.season!.result.kind, "none");
  assert.equal(some.stygian!.season!.difficulty, "Dire");

  const two = cards({ reads: [read("5269014", [90, 80])] }).stygian!.season!;
  assert.deepEqual(two.result, {
    kind: "fights",
    value: 2,
    total: 3,
    plus: false,
  });
  assert.equal(mayMissWins(two), false);
  const noTime = cards({ reads: [read("5269014", [90, null, 80])] }).stygian!;
  assert.equal(noTime.season!.result.kind, "none");
});

it("shows only Arcana when no act was saved, and no wins on floor 11 alone", () => {
  const { theater, abyss } = cards({
    wins: [
      win({ mode: "theater", scheduleId: "32", difficulty: 5, part: 0 }),
      win({ stage: 430 }),
    ],
  });
  assert.equal(theater!.season!.result.kind, "arcana");
  assert.equal(theater!.season!.arcana, null);
  assert.deepEqual(abyss!.season!.result, {
    kind: "none",
    text: "No wins yet",
  });
  assert.equal(abyss!.note, "Some wins may be missing");
});

it("names the running season when the newest saved one is older", () => {
  const later = new Date("2027-02-04T12:00:00Z");
  const { abyss, stygian } = cards(
    { wins: clears("126", 433), reads: [read("5269013", [90, 80, 70])] },
    new Date("2027-01-20T12:00:00Z"),
  );
  assert.equal(abyss!.note, "Nothing from January yet");
  assert.equal(stygian!.note, "Nothing from v7.3 yet");
  const ended = cards({ reads: [read("5269014", [90, 80, 70])] }, later);
  assert.match(ended.stygian!.note!, /^Ended Feb [34]$/);
});

it("still names seasons the site has no data for", () => {
  const { theater, abyss } = cards({
    wins: [
      win({ mode: "theater", scheduleId: "20", difficulty: 5, part: 10 }),
      win({ scheduleId: "999" }),
    ],
  });
  assert.equal(theater!.season!.title, "December 2025");
  assert.equal(theater!.note, "Nothing from December yet");
  assert.equal(abyss!.season!.title, "Season 999");
  assert.deepEqual(abyss!.season!.art, []);
});

it("shows art and no result for a mode with nothing saved", () => {
  for (const card of modeCards(account, saved({}), NOW)) {
    assert.equal(card.season, null);
    assert.equal(card.note, null);
    assert.equal(card.art.length, card.mode === "stygian" ? 3 : 1);
  }
});

it("opens on the server with the most saved", () => {
  const wins = [win({ server: "os_asia" }), win({}), win({ stage: 434 })];
  assert.deepEqual(savedServers({ wins, reads: [] }), ["os_usa", "os_asia"]);
  assert.deepEqual(savedServers({ wins: [], reads: [] }), []);
});

it("counts a floor 12 clear without stars as a win", () => {
  const stars = (wins: Win[]) => cards({ wins }).abyss!.season!.result;
  assert.deepEqual(stars([win({ result: 0 })]), {
    kind: "stars",
    value: 0,
    total: 9,
    plus: true,
  });
  // Only floor 11 was won.
  assert.equal(stars([win({ stage: 430 })]).kind, "none");
});
