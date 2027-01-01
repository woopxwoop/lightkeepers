import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { everyCharacterIn, ownerShare } from "./no-roster.ts";
import { solveAbyss, solveAbyssWithFallback } from "./solver.ts";

type Team = Parameters<typeof solveAbyss>[0][number];

function randomTeams(seed: number): Team[] {
  const rng = prng(seed);
  return Array.from({ length: 3 + rng.int(20) }, (_, i): Team => {
    const members = new Set<string>();
    while (members.size < 4) members.add(`c${rng.int(14)}`);
    const top = rng.next() * 100;
    return {
      team_key: `t${i}`,
      version_number: 1,
      members: [...members],
      members_names: [...members],
      usage_rate: rng.next() * 50,
      usage_total: 100,
      has_total: 1000,
      field_1_rate: top,
      field_2_rate: 100 - top,
    };
  });
}

const seats = (boards: ReturnType<typeof solveAbyss>) =>
  boards[0]?.assignments.map((a) => `${a.slot}:${a.team.team_key}`);

describe("a board without a roster", () => {
  it("is the best board over every team, with nobody missing", () => {
    let full = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const teams = randomTeams(seed);
      const expected = solveAbyss(teams, 1);
      if (expected[0]?.unfilled.length !== 0) continue;
      full++;
      const board = solveAbyssWithFallback(
        teams,
        teams,
        everyCharacterIn(teams),
        1,
      );
      assert.deepEqual(seats(board), seats(expected), `seed ${seed}`);
      assert.equal(board[0].isFallback, false, `seed ${seed}`);
      assert.deepEqual(board[0].neededCharacters, [], `seed ${seed}`);
    }
    assert.ok(full > 100, `only ${full} seeds had a full board`);
  });

  it("skips teams without a member list", () => {
    assert.deepEqual(
      everyCharacterIn([{ members: null }, { members: ["Furina"] }]),
      new Set(["Furina"]),
    );
  });
});

describe("ownerShare", () => {
  it("rounds, and never shows a used team as 0%", () => {
    assert.equal(ownerShare({ usage_rate: 44.19 }), "44%");
    assert.equal(ownerShare({ usage_rate: 1 }), "1%");
    assert.equal(ownerShare({ usage_rate: 0.6 }), "<1%");
  });
});
