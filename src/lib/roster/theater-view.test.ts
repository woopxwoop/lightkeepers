/** Unit tests for the Theater page's view logic. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TheaterSeason } from "../types/theater.ts";
import type { TheaterDifficultyReadiness } from "./theater-readiness.ts";
import {
  castCount,
  defaultDifficulty,
  enemyIcons,
  entrySteps,
  nearestServerOffset,
  seasonPicks,
  stageHint,
} from "./theater-view.ts";

const season = (seasonId: number, begin: string, end: string) =>
  ({
    seasonId,
    beginTime: `${begin} 04:00:00`,
    endTime: `${end} 03:59:59`,
    elements: [],
    openers: Array(6).fill({
      game_id: 1,
      name_id: "A",
      name: "A",
      element: null,
    }),
    guests: [],
    difficulties: [],
  }) satisfies TheaterSeason;

const december = season(32, "2026-12-01", "2027-01-01");
const january = season(33, "2027-01-01", "2027-02-01");
const november = season(31, "2026-11-01", "2026-12-01");

const readiness = (
  difficulty: number,
  ready: number,
  required: number,
  belowLevel = 0,
): TheaterDifficultyReadiness<null> => ({
  difficulty,
  minLevel: 70,
  required,
  limit: required + 4,
  ready: Array(ready).fill(null),
  belowLevel: Array(belowLevel).fill(null),
  levelUnknown: [],
  missing: Math.max(0, required - 1 - ready),
  missingUnowned: 0,
});

describe("seasonPicks", () => {
  /** `now` is the America server's clock unless it names an offset. */
  const picksAt = (now: string, utcOffset = -5) =>
    seasonPicks(
      [january, november, december],
      new Date(/[+-]\d\d:\d\d$/.test(now) ? now : `${now}-05:00`),
      utcOffset,
    ).map((p) => [p.when, p.month, p.countdown]);

  it("shows the running season, then the next", () => {
    assert.deepEqual(picksAt("2026-12-18T12:00:00"), [
      ["now", "December", "14 days left"],
      ["next", "January", "Starts in 14 days"],
    ]);
  });

  it("switches at the reset, and copes without a next season", () => {
    assert.deepEqual(picksAt("2027-01-01T03:00:00")[0], [
      "now",
      "December",
      "1 day left",
    ]);
    assert.deepEqual(picksAt("2027-01-01T04:00:00"), [
      ["now", "January", "31 days left"],
    ]);
  });

  it("uses the nearest game server's reset, not the player's clock", () => {
    // Pacific time is 3 hours behind the America server.
    assert.equal(picksAt("2027-01-01T01:30:00-08:00", -8)[0]![1], "January");
    assert.equal(picksAt("2027-01-01T00:30:00-08:00", -8)[0]![1], "December");
    assert.deepEqual(
      [-8, -3, 0, 2, 5.5, 8, 10].map(nearestServerOffset),
      [-5, -5, 1, 1, 8, 8, 8],
    );
  });

  it("shows nothing once every season is over", () => {
    assert.deepEqual(picksAt("2027-03-01T00:00:00"), []);
  });
});

describe("castCount", () => {
  it("counts the trials and one borrowed character, as the game does", () => {
    // Lunar: 28 to enter, 32 at most.
    assert.deepEqual(castCount(december, readiness(5, 18, 22)), {
      have: 25,
      yours: 18,
      needed: 28,
      limit: 32,
      missing: 3,
    });
    const enough = castCount(december, readiness(5, 21, 22));
    assert.equal(enough.have, enough.needed);
    assert.equal(enough.missing, 0);
  });

  it("stops at the maximum however many are ready", () => {
    const full = castCount(december, readiness(5, 60, 22));
    assert.equal(full.have, full.limit);
    assert.equal(full.yours, 25);
  });
});

describe("defaultDifficulty", () => {
  it("opens on the hardest one you can enter", () => {
    const difficulties = [
      readiness(1, 12, 2),
      readiness(2, 12, 6),
      readiness(3, 8, 10),
    ];
    assert.equal(defaultDifficulty({ eligible: [], difficulties }), 2);
  });

  it("opens on the easiest if you can't enter any", () => {
    const difficulties = [readiness(1, 0, 2, 3), readiness(2, 0, 6, 3)];
    assert.equal(defaultDifficulty({ eligible: [], difficulties }), 1);
  });

  it("opens on the hardest without levels to go by", () => {
    const difficulties = [readiness(1, 0, 2), readiness(2, 0, 6)];
    assert.equal(defaultDifficulty({ eligible: [], difficulties }), 2);
  });
});

describe("entrySteps", () => {
  const at = (...levels: number[]) =>
    levels.map((level) => ({
      progress: { level, ascension: 0, constellation: 0, talents: null },
    })) as never as { progress: { level: number } }[];
  const tier = (
    difficulty: number,
    missing: number,
    missingUnowned: number,
    levels: number[],
  ) => ({
    ...readiness(difficulty, 0, 0),
    ready: [],
    levelUnknown: [],
    belowLevel: at(...levels),
    missing,
    missingUnowned,
  });
  const steps = (
    difficulties: ReturnType<typeof tier>[],
    difficulty: number,
  ) => {
    const found = entrySteps(
      { eligible: [], difficulties } as never,
      difficulty,
    );
    return {
      ...found,
      levelOptions: found.levelOptions.map((c) => c.progress?.level),
    };
  };

  it("names the closest to level, with everyone tied for the last spot", () => {
    assert.deepEqual(steps([tier(5, 2, 0, [20, 60, 50, 50])], 5), {
      levelCount: 2,
      levelOptions: [60, 50, 50],
      newCharacters: 0,
      easier: null,
    });
  });

  it("points to a lower difficulty that levels alone can reach", () => {
    const tiers = [
      tier(3, 0, 0, [60, 40]),
      tier(4, 2, 0, [60, 40]),
      tier(5, 8, 6, [60, 40]),
    ];
    assert.deepEqual(steps(tiers, 5), {
      levelCount: 2,
      levelOptions: [60, 40],
      newCharacters: 6,
      easier: { difficulty: 4, levels: 2 },
    });
  });

  it("has nothing to suggest once you can enter", () => {
    assert.deepEqual(steps([tier(1, 0, 0, [20])], 1), {
      levelCount: 0,
      levelOptions: [],
      newCharacters: 0,
      easier: null,
    });
  });
});

describe("stageHint", () => {
  it("shortens the game's wording", () => {
    const label = (text: string) => {
      const hint = stageHint(text);
      return hint.kind === "element" ? `[${hint.element}]` : hint.label;
    };
    assert.deepEqual(
      [
        "Pyro characters have an advantage",
        "Shields have an advantage",
        "Ousia-aligned attacks have an advantage",
        "Characters who heal have an advantage",
        "Stellar Glimmer Reaction Advantage",
        "Energy Recharge advantage",
        "Lunar-Charged reactions have an advantage",
      ].map(label),
      [
        "[Pyro]",
        "Shields",
        "Ousia",
        "Healers",
        "Stellar Glimmer Reaction",
        "Energy Recharge",
        "Lunar-Charged reactions",
      ],
    );
  });

  it("marks warnings apart from advice", () => {
    assert.deepEqual(stageHint("Environmental hazards present"), {
      kind: "hazard",
      label: "Hazards",
    });
    assert.deepEqual(stageHint("Periodic Pyro Immunity"), {
      kind: "hazard",
      label: "Pyro immunity",
    });
  });
});

describe("enemyIcons", () => {
  it("shows a shared icon once and names everyone on it", () => {
    assert.deepEqual(
      enemyIcons([
        { icon: "Drake", name: "Skywatch" },
        { icon: "Guard", name: "Ruin Guard" },
        { icon: "Drake", name: "Earthguard" },
      ]),
      [
        { icon: "Drake", name: "Skywatch, Earthguard" },
        { icon: "Guard", name: "Ruin Guard" },
      ],
    );
  });
});
