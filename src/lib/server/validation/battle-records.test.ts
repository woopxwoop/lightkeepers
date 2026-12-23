import assert from "node:assert/strict";
import { it } from "node:test";
import { requireBattleTeams } from "#lib/server/validation/battle-records.js";

it("answers 400 to anything but version 2, such as a HoYoLAB file", () => {
  const refresh = {
    server: "os_usa",
    refreshedAt: "2026-12-20T12:00:00Z",
    ownedCharacterIds: [11],
    abyss: { mode: "abyss", seasons: [] },
    theater: { mode: "theater", seasons: [] },
    stygian: { mode: "stygian", seasons: [] },
  };
  // Valid apart from the version.
  const teams = {
    server: "os_usa",
    readAt: "2026-12-20T12:00:00Z",
    stygian: [],
  };
  for (const body of [{}, refresh, teams, { ...teams, version: 1 }])
    assert.throws(
      () => requireBattleTeams(body, []),
      (err: { status?: number }) => err.status === 400,
    );
  assert.deepEqual(requireBattleTeams({ ...teams, version: 2 }, []).teams, []);
});
