/**
 * Endgame for the companion app (docs/sync-endgame.md).
 *
 * The rules, on random rosters and teams, through random choices: a board never
 * seats a character twice or one the player lacks without saying so, and using
 * an offer gives that team there and changes only the slots it named.
 *
 * Run: pnpm exec tsx --test src/lib/server/sync-endgame.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it, mock } from "node:test";
import type { AbyssTeam, Character, StygianTeam } from "../definitions.ts";
import { e2eTheaterSeasons } from "../e2e/fixtures.ts";
import { prng } from "../testing/prng.ts";
import type { StaticBoards } from "./static-boards.ts";
import {
  syncEndgame,
  type SyncEndgameRequest,
  type SyncEndgameSources,
} from "./sync-endgame.ts";

const now = new Date("2026-12-22T12:00:00Z");
const NAMES = Array.from({ length: 16 }, (_, i) => `C${i}`);
const ELEMENTS = ["Pyro", "Hydro", "Anemo", "Electro"];
const rows = NAMES.map((name_id, i) => ({
  name_id,
  name: `Name ${i}`,
  game_id: i,
  element: ELEMENTS[i % 4],
  weapon_type: "WEAPON_POLE",
  rarity: 5,
  released_at: "2020-09-28",
})) as unknown as Character[];

const enemy = (id: number) => ({
  id,
  enemy_name: `Boss ${id}`,
  asset: `UI_Boss_${id}`,
});
const chambers = [1, 2, 3].map((chamber) => ({
  chamber,
  monsterLevel: 95,
  enemies: [{ id: chamber, name: `Foe ${chamber}`, asset: "UI_Foe" }],
}));

type Random = ReturnType<typeof prng>;

function teamsFrom(random: Random, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const members = NAMES.toSorted(() => random.next() - 0.5).slice(0, 4);
    const [a, b, c] = [random.int(100), random.int(100), random.int(100)];
    return {
      team_key: `team-${i}`,
      members,
      members_names: members,
      usage_rate: 1 + random.int(90),
      usage_total: 100,
      has_total: 1000,
      version_number: 1,
      field_1_rate: a,
      field_2_rate: b,
      field_3_rate: c,
      avg_usage_rate: 1,
    };
  });
}

function boardsFrom(random: Random): StaticBoards {
  return {
    latestAbyssVersion: { version_number: 1 },
    latestStygianVersion: { version_number: 1 },
    allTeamsAbyss: teamsFrom(random, 40) as AbyssTeam[],
    allTeamsStygian: teamsFrom(random, 60) as StygianTeam[],
    stygianEnemies: { top: enemy(1), middle: enemy(2), bottom: enemy(3) },
    abyssEnemies: {
      top: chambers,
      bottom: chambers,
      buffName: "Moon",
      openTime: "2026-12-16T04:00:00+00:00",
    },
    stygianSchedule: {
      scheduleId: 1,
      openTime: "2026-11-11T10:00:00+00:00",
      closeTime: null,
      challengeName: "7.2",
    },
    abyssForecast: null,
  } as unknown as StaticBoards;
}

type Saved = { name_id: string; isOwned: boolean; progress: unknown }[];
const rosterFrom = (random: Random, share: number): Saved =>
  NAMES.map((name_id) => ({
    name_id,
    isOwned: random.next() < share,
    progress: {
      level: 1 + random.int(90),
      ascension: 0,
      constellation: 0,
      talents: { normal: 1, skill: 1, burst: 1 },
      weapon: null,
    },
  }));

const sources = (
  saved: unknown,
  boards: StaticBoards,
  more: Partial<SyncEndgameSources> = {},
): SyncEndgameSources => ({
  roster: { read: async () => ({ data: saved, rev: "1", error: null }) },
  characters: async () => rows,
  boards: async () => boards,
  seasons: async () => e2eTheaterSeasons(now),
  ...more,
});

const down = async () => {
  throw new Error("down");
};

async function ask(
  from: SyncEndgameSources,
  request: Partial<SyncEndgameRequest> = {},
) {
  const { data, error } = await syncEndgame(from, "user", {
    now,
    utcOffset: 0,
    ...request,
  });
  assert.equal(error, null);
  return data!;
}
type Answer = Awaited<ReturnType<typeof ask>>;
type Slot = NonNullable<
  NonNullable<Answer["abyss"] | Answer["stygian"]>["slots"]
>[number];
type Slots = Pick<Slot, "slot" | "members" | "missing" | "offers">[];

const at = (slots: Slots, slot: string) => slots.find((s) => s.slot === slot)!;
const missingIn = (slots: Slots) =>
  slots.reduce((sum, { missing }) => sum + missing.length, 0);

describe("boards", () => {
  it("hold their rules through any choices", async () => {
    let used = 0;
    let partial = 0;
    for (let seed = 0; seed < 24; seed++) {
      const random = prng(seed);
      const boards = boardsFrom(random);
      const saved = rosterFrom(random, [1, 0.8, 0.5][seed % 3]!);
      const owned = new Set(
        saved.filter((c) => c.isOwned).map((c) => c.name_id),
      );
      const from = sources(saved, boards);
      for (const mode of ["abyss", "stygian"] as const) {
        const first = (await ask(from))[mode]!;
        if (!first.slots) continue;
        assert.equal(first.changed, false);
        const allowed = missingIn(first.slots);
        assert.equal(first.closest, allowed > 0);
        if (allowed) partial++;
        let slots: Slots = first.slots;
        for (let step = 0; step < 6; step++) {
          const seated = slots.flatMap(({ members }) => members);
          assert.equal(new Set(seated).size, seated.length, "seated twice");
          for (const team of [...slots, ...slots.flatMap((s) => s.offers)]) {
            assert.deepEqual(
              team.missing.toSorted(),
              team.members.filter((id) => !owned.has(id)).toSorted(),
            );
          }
          for (const { members, offers } of slots) {
            const inUse = offers.filter((offer) => offer.inUse);
            assert.deepEqual(
              inUse.map((offer) => offer.members),
              [members],
            );
          }

          const choices = slots.flatMap(({ slot, offers }) =>
            offers.map((offer) => ({ slot, offer })),
          );
          const { slot, offer } = choices[random.int(choices.length)]!;
          const pins = { ...offer.pins, v: "1" };
          const next = (await ask(from, { mode, pins }))[mode]!;
          assert.deepEqual(at(next.slots!, slot).members, offer.members);
          assert.equal(next.changed, Object.keys(offer.pins).length > 0);
          assert.ok(missingIn(next.slots!) <= allowed);
          for (const before of slots) {
            if (before.slot === slot) continue;
            const after = at(next.slots!, before.slot);
            const moved = after.members.join() !== before.members.join();
            const short = {
              abyss: ["1st half", "2nd half"],
              stygian: ["F1", "F2", "F3"],
            };
            const label = short[mode][slots.indexOf(before)]!;
            // A reset may move more than the offer's own board would.
            if (next.changed) {
              assert.equal(moved, offer.changes.includes(label), label);
            }
          }
          if (!next.changed) assert.deepEqual(next, first);
          slots = next.slots!;
          used++;
        }
      }
    }
    assert.ok(used > 150, `only ${used} choices`);
    assert.ok(partial > 2, `only ${partial} boards with missing characters`);
  });

  it("are the same kept as solved again, whoever asked before", async () => {
    const random = prng(3);
    const boards = boardsFrom(random);
    for (let i = 0; i < 10; i++) {
      const from = (data: StaticBoards) => sources(saved, data);
      const saved = rosterFrom(random, 0.7);
      const kept = await ask(from(boards));
      assert.deepEqual(await ask(from(boards)), kept);
      assert.deepEqual(await ask(from(structuredClone(boards))), kept);
    }
  });

  it("ignore pins that can't be used", async () => {
    const random = prng(1);
    const from = sources(rosterFrom(random, 1), boardsFrom(random));
    const best = await ask(from, { mode: "abyss" });
    for (const pins of [
      { top: "nothing" },
      { top: "team-1", bottom: "team-1" },
      { middle: "team-1" },
    ]) {
      const { abyss } = await ask(from, { mode: "abyss", pins });
      assert.deepEqual(abyss!.slots, best.abyss!.slots);
      assert.equal(abyss!.changed, false);
    }
  });

  it("aren't solved again for teams that don't exist", async () => {
    const random = prng(1);
    const from = sources(rosterFrom(random, 1), boardsFrom(random));
    for (const mode of ["abyss", "stygian"] as const) {
      const [best] = (await ask(from, { mode }))[mode]!.slots!;
      const [pick] = best!.offers.filter((offer) => !offer.inUse);
      for (const pins of [{ top: "gone" }, { ...pick!.pins, bottom: "gone" }]) {
        const [slot] = (await ask(from, { mode, pins }))[mode]!.slots!;
        // The kept board's own list, not an equal one.
        assert.equal(slot!.offers, best!.offers);
      }
    }
  });

  it("use the predicted teams, without usage, until there is data", async () => {
    const random = prng(2);
    const boards = boardsFrom(random);
    const teams = teamsFrom(random, 30).map((team) => ({
      ...team,
      team_key: "p" + team.team_key,
    }));
    const forecast = {
      afterVersion: 1,
      closeTime: "2027-01-16T04:00:00Z",
      enemies: {
        top: chambers,
        bottom: chambers,
        buffName: "New Moon",
        openTime: "2026-12-20T04:00:00Z",
      },
      teams,
    };
    const from = sources(rosterFrom(random, 1), {
      ...boards,
      abyssForecast: forecast,
    } as unknown as StaticBoards);
    const { abyss } = await ask(from);
    assert.equal(abyss!.predicted, true);
    assert.deepEqual(abyss!.meta, ["New Moon", "Opened Dec 20, 2026"]);
    const predicted = new Set(teams.map(({ members }) => members.join()));
    for (const { members, usage } of abyss!.slots!) {
      assert.ok(predicted.has(members.join()));
      assert.equal(usage, null);
    }
    const early = new Date("2026-12-19T12:00:00Z");
    const before = await ask(from, { now: early });
    assert.equal(before.abyss!.predicted, false);
    assert.deepEqual(before.abyss!.meta, ["Moon", "Updated Dec 16, 2026"]);
  });
});

describe("theater", () => {
  /** Counted again here, from the rules in `theater-readiness.ts`. */
  it("counts exactly who can join", async () => {
    mock.method(console, "error", () => {});
    for (let seed = 0; seed < 100; seed++) {
      const random = prng(seed);
      const saved = rosterFrom(random, 0.6);
      const { theater } = await ask(
        sources(saved, null as never, { boards: down }),
      );
      assert.deepEqual(
        theater!.map(({ when }) => when),
        ["now", "next"],
      );
      for (const season of theater!) {
        const able = saved.filter(
          (c, i) => c.isOwned && season.elements.includes(ELEMENTS[i % 4]!),
        );
        for (const d of season.difficulties) {
          const level = (c: Saved[number]) =>
            (c.progress as { level: number }).level;
          // Level 1 with nothing raised is a level nobody set.
          const joins = able.filter(
            (c) => level(c) === 1 || level(c) >= d.minLevel,
          );
          const ids = (list: { id: string }[]) =>
            list.map(({ id }) => id).toSorted();
          assert.deepEqual(
            ids(d.cast.ready),
            joins.map((c) => c.name_id).toSorted(),
          );
          assert.deepEqual(
            ids(d.cast.below),
            able
              .filter((c) => !joins.includes(c))
              .map((c) => c.name_id)
              .toSorted(),
          );
          assert.equal(d.count, season.trials.length + joins.length);
          assert.equal(d.missing, Math.max(0, d.required - d.count));
          const levels = d.cast.ready.map((c) => c.level ?? 0);
          assert.deepEqual(
            levels,
            levels.toSorted((a, b) => b - a),
          );
        }
      }
    }
  });
});

describe("the answer", () => {
  const random = prng(7);
  const boards = boardsFrom(random);
  const saved = rosterFrom(random, 0.8);

  it("describes every character it names", async () => {
    const data = await ask(sources(saved, boards));
    const named = JSON.stringify([data.abyss, data.stygian, data.theater])
      .match(/"(C\d+|Navia)"/g)!
      .map((id) => id.slice(1, -1));
    for (const id of named) assert.ok(data.characters[id], id);
    assert.equal(data.characters.Navia!.name, "Navia");
  });

  it("has the fields of the example in the docs", async () => {
    /** Every path in it, with ids and list positions left out. */
    const fields = (value: unknown, path = ""): string[] => {
      if (value === null || typeof value !== "object") return [];
      if (Array.isArray(value)) return value.flatMap((v) => fields(v, path));
      return Object.entries(value).flatMap(([key, v]) => {
        const at = path + "." + (path === ".characters" ? "*" : key);
        return /\.pins$/.test(path) ? [] : [at, ...fields(v, at)];
      });
    };
    const example = JSON.parse(
      readFileSync(
        new URL("../../../docs/sync-endgame.example.json", import.meta.url),
        "utf8",
      ),
    );
    const real = new Set(fields(await ask(sources(saved, boards))));
    // Only some hints have an element, and only some rosters an easier way in.
    const maybe = /hints\.(element|label)$|\.easier\./;
    const wanted = new Set(fields(example));
    assert.deepEqual(
      [...wanted].filter((f) => !real.has(f) && !maybe.test(f)),
      [],
    );
    assert.deepEqual(
      [...real].filter((f) => !wanted.has(f) && !maybe.test(f)),
      [],
    );
  });

  it("shows no teams until a roster is saved, but still the season", async () => {
    for (const nothing of [null, []]) {
      const data = await ask(sources(nothing, boards));
      assert.equal(data.hasRoster, false);
      assert.equal(data.abyss, null);
      assert.equal(data.stygian, null);
      const [season] = data.theater!;
      assert.equal(season!.difficulties[0]!.cast.ready.length, 0);
      assert.ok(season!.difficulties[0]!.acts.length);
    }
  });

  it("keeps the rest when one part can't be loaded", async () => {
    mock.method(console, "error", () => {});
    const noTheater = await ask(sources(saved, boards, { seasons: down }));
    assert.equal(noTheater.theater, null);
    assert.ok(noTheater.abyss?.slots);
    const noBoards = await ask(sources(saved, boards, { boards: down }));
    assert.equal(noBoards.abyss, null);
    assert.equal(noBoards.stygian, null);
    assert.ok(noBoards.theater?.length);
    mock.restoreAll();
  });

  it("doesn't answer without the roster", async () => {
    const error = new Error("database");
    const { data, error: got } = await syncEndgame(
      sources(null, boards, {
        roster: { read: async () => ({ data: null, rev: null, error }) },
      } as never),
      "user",
      { now, utcOffset: 0 },
    );
    assert.equal(data, null);
    assert.equal(got, error);
  });

  it("gives only the board asked for", async () => {
    const data = await ask(sources(saved, boards), { mode: "abyss" });
    assert.deepEqual(Object.keys(data).toSorted(), [
      "abyss",
      "characters",
      "hasRoster",
    ]);
  });
});
