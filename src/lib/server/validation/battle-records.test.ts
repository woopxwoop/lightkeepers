import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import type { BattleChroniclePayload } from "#lib/boards/battle-chronicle.js";
import { requireBattleRefresh } from "#lib/server/validation/battle-records.js";

const NOW = Date.parse("2026-12-22T00:00:00Z");
/** The documented upload, which released companion apps keep sending. */
const example = () =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../../../docs/sync-battle-records.example.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as BattleChroniclePayload;

const refused = (change: (refresh: BattleChroniclePayload) => void) => {
  const refresh = example();
  change(refresh);
  assert.throws(
    () => requireBattleRefresh(refresh, NOW),
    (err: { status?: number }) => err.status === 400,
  );
};

it("accepts the documented example", () => {
  const { records, owned, refreshedAt } = requireBattleRefresh(example(), NOW);
  assert.deepEqual(
    records.map((r) => `${r.mode} ${r.scheduleId}`),
    ["abyss 126", "theater 32", "stygian 5269013"],
  );
  assert.equal(owned.length, 5);
  assert.equal(refreshedAt, "2026-12-20T12:00:00.000Z");
});

it("refuses seasons HoYoLAB wouldn't show", () => {
  refused((r) => (r.theater.seasons[0]!.closes = "2026-08-01T00:00:00Z"));
  refused((r) => (r.abyss.seasons[0]!.closes = "2027-06-16T00:00:00Z"));
  refused((r) => {
    const [season] = r.theater.seasons;
    r.theater.seasons = ["30", "31", "32"].map((scheduleId) => ({
      ...season!,
      scheduleId,
    }));
  });
});

it("refuses a fight listed twice, or a character twice in a team", () => {
  refused((r) => {
    const { fights } = r.theater.seasons[0]!;
    fights.push(fights[0]!);
  });
  refused((r) => {
    const { bosses } = r.stygian.seasons[0]!;
    bosses.push(bosses[0]!);
  });
  refused((r) => {
    const { floors } = r.abyss.seasons[0]!;
    floors.push(floors[0]!);
  });
  refused((r) => {
    r.abyss.seasons[0]!.floors[0]!.chambers[0]!.halves[0]!.team = [1, 1];
  });
});
