import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import type { StygianCheapClearRow, StygianTeam } from "../definitions.ts";
import { everyCharacterIn, everyoneOwned, ownerShare } from "./no-roster.ts";
import { solveAbyss, solveAbyssWithFallback, solveStygian } from "./solver.ts";
import { stygianEndgameSolver } from "./stygian-board.ts";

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

function randomStygianTeams(seed: number): StygianTeam[] {
  const rng = prng(seed);
  return randomTeams(seed).map((team): StygianTeam => {
    const fields = [rng.next(), rng.next(), rng.next()];
    const total = fields[0]! + fields[1]! + fields[2]!;
    return {
      ...team,
      avg_usage_rate: 0,
      field_1_rate: (100 * fields[0]!) / total,
      field_2_rate: (100 * fields[1]!) / total,
      field_3_rate: (100 * fields[2]!) / total,
    };
  });
}

describe("a Stygian board without a roster", () => {
  const slotEnemies = { top: 1, middle: 2, bottom: 3 };

  function solve(
    solverMode: "yshelper" | "hybrid" | "video-c0r0",
    teams: StygianTeam[],
    settledRows: StygianCheapClearRow[],
  ) {
    return stygianEndgameSolver({
      solverMode,
      maxCost: 4,
      // Half the cast is missing from the catalog, as on a release day.
      owned: everyoneOwned([{ name_id: "c0" }, { name_id: "spare" }], teams),
      ownedTeams: teams,
      allTeams: teams,
      mapping: new Map(),
      slotEnemies,
      cheapStatus: settledRows.length > 0 ? "ready" : "empty",
      settledRows,
    })?.solve({});
  }

  it("seats the best of every team in each mode, with nobody missing", () => {
    let full = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const teams = randomStygianTeams(seed);
      const expected = solveStygian(teams, 1)[0];
      if (expected?.unfilled.length !== 0) continue;
      full++;
      const rows = teams.flatMap((team) =>
        [1, 2, 3].map((enemy_id): StygianCheapClearRow => ({
          ...team,
          members: team.members!,
          enemy_id,
          min_cost: 0,
          frontier: [{ c: 0, t: 60 + enemy_id }],
        })),
      );
      const usage = solve("yshelper", teams, []);
      assert.deepEqual(
        usage?.assignments.map((a) => `${a.slot}:${a.team.team_key}`),
        expected.assignments.map((a) => `${a.slot}:${a.team.team_key}`),
        `seed ${seed}`,
      );
      for (const board of [
        usage,
        solve("hybrid", teams, rows),
        solve("video-c0r0", teams, rows),
      ]) {
        assert.ok(board, `seed ${seed}`);
        assert.deepEqual(board.unfilled, [], `seed ${seed}`);
        assert.equal(board.isFallback, false, `seed ${seed}`);
        assert.deepEqual(board.neededCharacters, [], `seed ${seed}`);
      }
    }
    assert.ok(full > 50, `only ${full} seeds had a full board`);
  });
});

describe("ownerShare", () => {
  it("rounds, and never shows a used team as 0%", () => {
    assert.equal(ownerShare({ usage_rate: 44.19 }), "44%");
    assert.equal(ownerShare({ usage_rate: 1 }), "1%");
    assert.equal(ownerShare({ usage_rate: 0.6 }), "<1%");
  });
});
