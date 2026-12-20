/**
 * Unit tests for Imaginarium Theater readiness.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RosterProgress } from "../definitions.ts";
import type { TheaterCharacter, TheaterSeason } from "../types/theater.ts";
import { DEFAULT_ROSTER_PROGRESS } from "./roster-progress.ts";
import { theaterReadiness } from "./theater-readiness.ts";

const named = (name: string, game_id: number, element: string) =>
  ({ game_id, name_id: name, name, element }) satisfies TheaterCharacter;

const ARLECCHINO = named("Arlecchino", 1, "Pyro");
const CHASCA = named("Chasca", 2, "Anemo");

/** December 2026, cut down to one opener, one guest and two difficulties. */
const season: TheaterSeason = {
  seasonId: 32,
  beginTime: "2026-12-01 04:00:00",
  endTime: "2027-01-01 03:59:59",
  elements: ["Pyro", "Hydro", "Geo"],
  openers: [ARLECCHINO],
  guests: [CHASCA],
  difficulties: [
    {
      difficulty: 1,
      minLevel: 60,
      minAlternates: 2,
      maxAlternates: 4,
      acts: [],
      arcana: [],
    },
    {
      difficulty: 3,
      minLevel: 70,
      minAlternates: 4,
      maxAlternates: 8,
      acts: [],
      arcana: [],
    },
  ],
};

/** An owned character; no level means the roster doesn't know it. */
function owned(
  game_id: number,
  name: string,
  element: string | null,
  level?: number,
) {
  return {
    game_id,
    name,
    element,
    isOwned: true,
    progress: level == null ? null : ({ level } as RosterProgress),
  };
}

const names = (characters: { name: string }[]) => characters.map((c) => c.name);

describe("theaterReadiness", () => {
  it("allows owned characters of the season's elements, and guests", () => {
    const { eligible } = theaterReadiness(season, [
      owned(10, "Xiangling", "Pyro", 80),
      owned(2, "Chasca", "Anemo", 80),
      owned(11, "Jean", "Anemo", 90),
      { ...owned(12, "Yelan", "Hydro", 90), isOwned: false },
    ]);
    assert.deepEqual(names(eligible), ["Xiangling", "Chasca"]);
  });

  it("leaves out Opening Characters, owned or not", () => {
    const result = theaterReadiness(season, [
      owned(1, "Arlecchino", "Pyro", 90),
    ]);
    assert.deepEqual(result.eligible, []);
    assert.equal(result.difficulties[0]!.missing, 2);
  });

  it("sorts by each difficulty's own level requirement", () => {
    const { difficulties } = theaterReadiness(season, [
      owned(10, "Xiangling", "Pyro", 60),
      owned(13, "Barbara", "Hydro", 70),
      owned(14, "Noelle", "Geo", 59),
    ]);
    const [easy, hard] = difficulties;
    assert.deepEqual(names(easy!.ready), ["Xiangling", "Barbara"]);
    assert.deepEqual(names(easy!.belowLevel), ["Noelle"]);
    assert.equal(easy!.missing, 0);
    assert.deepEqual(names(hard!.ready), ["Barbara"]);
    assert.deepEqual(names(hard!.belowLevel), ["Xiangling", "Noelle"]);
    assert.equal(hard!.missing, 3);
    assert.equal(hard!.missingUnowned, 1);
  });

  it("assumes a character whose level isn't set is ready", () => {
    const untouched = {
      ...owned(13, "Barbara", "Hydro"),
      progress: { ...DEFAULT_ROSTER_PROGRESS, constellation: 6 },
    };
    const { difficulties } = theaterReadiness(season, [
      owned(10, "Xiangling", "Pyro"),
      untouched,
      owned(14, "Noelle", "Geo", 20),
    ]);
    for (const tier of difficulties) {
      assert.deepEqual(names(tier.ready), ["Xiangling", "Barbara"]);
      assert.deepEqual(names(tier.levelUnknown), ["Xiangling", "Barbara"]);
      assert.deepEqual(names(tier.belowLevel), ["Noelle"]);
    }
    assert.deepEqual(
      difficulties.map((d) => d.missing),
      [0, 2],
    );
  });

  it("trusts level 1 from an import", () => {
    const weapon = { key: "Deathmatch", level: 1, ascension: 0, refinement: 1 };
    const { difficulties } = theaterReadiness(season, [
      {
        ...owned(10, "Xiangling", "Pyro"),
        progress: { ...DEFAULT_ROSTER_PROGRESS, level: 90, weapon },
      },
      {
        ...owned(13, "Barbara", "Hydro"),
        progress: { ...DEFAULT_ROSTER_PROGRESS, weapon },
      },
    ]);
    assert.deepEqual(names(difficulties[0]!.belowLevel), ["Barbara"]);
  });

  it("allows the Traveler, who can use any of the season's elements", () => {
    const result = theaterReadiness(season, [owned(5, "Traveler", null, 90)]);
    assert.deepEqual(names(result.eligible), ["Traveler"]);
    assert.deepEqual(names(result.difficulties[1]!.ready), ["Traveler"]);
  });

  it("needs the whole cast for an empty roster, without counting on a friend", () => {
    assert.deepEqual(
      theaterReadiness(season, []).difficulties.map((d) => d.missing),
      [2, 4],
    );
  });

  it("says when a friend's character is enough", () => {
    const { difficulties } = theaterReadiness(season, [
      owned(10, "Xiangling", "Pyro", 90),
    ]);
    assert.deepEqual(
      difficulties.map((d) => [d.missing, d.friendFills]),
      [
        [1, true],
        [3, false],
      ],
    );
  });

  it("passes on how many each difficulty allows", () => {
    assert.deepEqual(
      theaterReadiness(season, []).difficulties.map((d) => d.limit),
      [4, 8],
    );
  });
});
