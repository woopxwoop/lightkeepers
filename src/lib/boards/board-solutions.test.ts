import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { teamsFingerprint } from "./board-solutions.ts";

describe("teamsFingerprint", () => {
  const team = (
    team_key: string,
    field_1_rate: number,
    field_2_rate: number,
  ) => ({
    team_key,
    usage_rate: 1,
    field_1_rate,
    field_2_rate,
  });

  it("changes when teams keep their keys but trade halves", () => {
    assert.notEqual(
      teamsFingerprint([team("a", 100, 0), team("b", 0, 100)]),
      teamsFingerprint([team("a", 0, 100), team("b", 100, 0)]),
    );
  });

  it("ignores order", () => {
    const [a, b] = [team("a", 60, 40), team("b", 30, 70)];
    assert.equal(teamsFingerprint([a, b]), teamsFingerprint([b, a]));
  });
});
