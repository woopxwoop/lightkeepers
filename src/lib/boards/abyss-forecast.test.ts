import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  currentAbyssForecast,
  isAbyssForecastUsable,
  parseAbyssForecast,
} from "./abyss-forecast.ts";
import { abyssEndgameSolver } from "./abyss-board.ts";
import type { AbyssForecast } from "../types/abyss-forecast.ts";

function team(members: string[], top: number, rate: number) {
  return {
    team_key: members.join(","),
    members,
    members_names: members,
    field_1_rate: top,
    field_2_rate: 100 - top,
    usage_rate: rate,
    usage_total: rate,
    has_total: 0,
    version_number: 65,
  };
}

const forecast: AbyssForecast = {
  afterVersion: 64,
  closeTime: "2027-01-16T03:59:59Z",
  enemies: {
    top: [],
    bottom: [],
    buffName: "Glistening Moon",
    openTime: "2026-12-16T04:00:00Z",
  },
  teams: [
    team(["A", "B", "C", "D"], 90, 100),
    team(["E", "F", "G", "H"], 10, 80),
    team(["I", "J", "K", "L"], 10, 40),
  ],
};
const open = Date.parse("2026-12-17T00:00:00Z");

describe("currentAbyssForecast", () => {
  it("shows while its Abyss is open and has no data", () => {
    assert.equal(currentAbyssForecast(forecast, 64, open), forecast);
  });

  it("gives way as soon as real data arrives", () => {
    assert.equal(currentAbyssForecast(forecast, 65, open), null);
  });

  it("hides before opening, after closing and with bad dates", () => {
    const before = Date.parse("2026-12-15T00:00:00Z");
    const after = Date.parse("2027-01-17T00:00:00Z");
    assert.equal(currentAbyssForecast(forecast, 64, before), null);
    assert.equal(currentAbyssForecast(forecast, 64, after), null);
    const undated = { ...forecast, closeTime: "" };
    assert.equal(currentAbyssForecast(undated, 64, open), null);
    assert.equal(currentAbyssForecast(null, 64, open), null);
  });

  it("is usable before opening, so a loaded tab can switch to it", () => {
    const before = Date.parse("2026-12-15T00:00:00Z");
    assert.equal(isAbyssForecastUsable(forecast, 64, before), true);
    assert.equal(isAbyssForecastUsable(forecast, 65, before), false);
  });

  it("only seats predicted teams the account can build", () => {
    const solver = abyssEndgameSolver({
      ownedTeams: forecast.teams,
      allTeams: forecast.teams,
      ownedNames: new Set(["A", "B", "C", "D", "I", "J", "K", "L"]),
    });
    const keys = solver.solve({})?.assignments.map((a) => a.team.team_key);
    assert.deepEqual(keys?.sort(), ["A,B,C,D", "I,J,K,L"]);
  });
});

describe("parseAbyssForecast", () => {
  const chamber = {
    chamber: 1,
    monsterLevel: 100,
    enemies: [{ id: 1, name: "Wolf", asset: null }],
  };
  const file = {
    ...forecast,
    enemies: { ...forecast.enemies, top: [chamber] },
  };

  it("accepts a complete file", () => {
    assert.equal(parseAbyssForecast(file), file);
  });

  it("rejects files the page could not render", () => {
    const [first] = file.teams;
    const broken: unknown[] = [
      null,
      { ...file, teams: [] },
      { ...file, teams: [{ ...first, members: null }] },
      { ...file, teams: [{ ...first, usage_rate: "5" }] },
      { ...file, enemies: { ...file.enemies, bottom: undefined } },
      { ...file, enemies: { ...file.enemies, top: [{ chamber: 1 }] } },
      { ...file, closeTime: undefined },
    ];
    for (const data of broken) assert.equal(parseAbyssForecast(data), null);
  });
});
