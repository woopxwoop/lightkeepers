import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { battleTeamsUpload as readUpload } from "#lib/boards/battle-teams.js";
import { stygianSeasonCloses } from "#lib/boards/stygian-seasons.js";
import { prng } from "#lib/testing/prng.js";

const battleTeamsUpload = (upload: unknown) => readUpload(upload, []);

type Fight = {
  fight: number;
  team: number[];
  travelerElement?: string;
  seconds?: number;
};
type Run = { scheduleId: number; difficulty: number; fights: Fight[] };
type Upload = {
  version: number;
  server: string;
  readAt: string;
  ownedCharacterIds?: number[];
  stygian: Run[];
};

/** The documented upload, which released companion apps keep sending. */
const example = () =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../../docs/sync-battle-records.v2.example.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as Upload;

it("reads the documented example", () => {
  const upload = battleTeamsUpload(example());
  assert.deepEqual(
    upload.teams.map((t) => [t.scheduleId, t.difficulty, t.stage, t.team]),
    [
      ["5269012", 5, 1, [10000025, 10000046]],
      ["5269012", 5, 3, [10000005, 10000032]],
      ["5269013", 4, 1, [10000046, 10000089]],
    ],
  );
  assert.deepEqual(
    upload.teams.map((t) => t.travelerElement),
    ["", "Cryo", ""],
  );
  assert.equal(upload.owned?.length, 5);
  assert.deepEqual(upload.unknownSeasons, []);
});

it("keeps the fastest time of a repeated team", () => {
  const seconds = (...times: (number | undefined)[]) => {
    const upload = example();
    upload.stygian = times.map((time) => ({
      scheduleId: 5269012,
      difficulty: 5,
      fights: [{ fight: 1, team: [10000046], seconds: time }],
    }));
    return battleTeamsUpload(upload).teams.map((t) => t.seconds);
  };
  assert.deepEqual(seconds(90, 74, undefined, 80), [74]);
  assert.deepEqual(seconds(undefined, undefined), [null]);
});

it("reads an upload without owned characters", () => {
  const { ownedCharacterIds: _, ...upload } = example();
  assert.equal(battleTeamsUpload(upload).owned, null);
});

it("skips and names seasons it doesn't know", () => {
  const upload = example();
  upload.stygian[1]!.scheduleId = 5999999;
  const { teams, seasons, unknownSeasons } = battleTeamsUpload(upload);
  assert.deepEqual(unknownSeasons, ["5999999"]);
  assert.deepEqual(
    seasons.map((s) => s.scheduleId),
    ["5269012"],
  );
  assert.ok(teams.every((t) => t.scheduleId === "5269012"));
});

it("ends a season at 10:00 server time", () => {
  const closes = (server: "os_usa" | "os_euro" | "os_asia" | "os_cht") =>
    stygianSeasonCloses("5269013", server);
  // America's as the game sent it, 1798038000.
  assert.equal(closes("os_usa"), "2026-12-23T15:00:00.000Z");
  assert.equal(closes("os_euro"), "2026-12-23T09:00:00.000Z");
  assert.equal(closes("os_asia"), "2026-12-23T02:00:00.000Z");
  assert.equal(closes("os_cht"), closes("os_asia"));
});

it("refuses what the game can't send", () => {
  const refused = (change: (upload: Upload) => void) => {
    const upload = example();
    change(upload);
    assert.throws(() => battleTeamsUpload(upload));
  };
  const fights = (upload: Upload) => upload.stygian[0]!.fights;
  refused((u) => (u.version = 3));
  refused((u) => (u.server = "cn_gf01"));
  refused((u) => (u.readAt = "soon"));
  refused((u) => (u.stygian[0]!.difficulty = 7));
  refused((u) => (u.stygian[0]!.fights = []));
  refused((u) => (fights(u)[0]!.fight = 4));
  refused((u) => (fights(u)[0]!.fight = 0));
  refused((u) => (fights(u)[1]!.fight = 1));
  refused((u) => (fights(u)[0]!.seconds = 0));
  refused((u) => (fights(u)[0]!.seconds = 36_001));
  refused((u) => (fights(u)[0]!.team = []));
  refused((u) => (fights(u)[0]!.team = [1, 2, 3, 4, 5]));
  refused((u) => (fights(u)[0]!.team = [10000046, 10000046]));
  // The twins are one character.
  refused((u) => (fights(u)[0]!.team = [10000005, 10000007]));
});

it("keeps every different team once with its fastest time, whatever the order (random)", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const { int } = prng(seed);
    const twins = [10000005, 10000007];
    const others = [10000025, 10000032];
    const shuffled = <T>(list: T[]) => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    };
    // Few choices of each, so repeats are common.
    const stygian: Run[] = Array.from({ length: 1 + int(8) }, () => ({
      scheduleId: [5269012, 5269013, 5999999][int(3)]!,
      difficulty: 5 + int(2),
      fights: shuffled([1, 2, 3])
        .slice(0, 1 + int(3))
        .map((fight) => ({
          fight,
          team: shuffled([twins[int(2)]!, ...others]).slice(0, 1 + int(2)),
          ...(int(2) ? { travelerElement: ["Cryo", "Pyro"][int(2)]! } : {}),
          ...(int(3) ? { seconds: 1 + int(300) } : {}),
        })),
    }));
    const read = (runs: Run[]) =>
      battleTeamsUpload({ ...example(), stygian: runs })
        .teams.map((t) =>
          [
            t.scheduleId,
            t.difficulty,
            t.stage,
            t.team.join("+"),
            t.travelerElement,
            t.seconds ?? Infinity,
          ].join("|"),
        )
        .sort();

    const fastest = new Map<string, number>();
    for (const run of stygian) {
      if (run.scheduleId === 5999999) continue;
      for (const { fight, team, travelerElement, seconds } of run.fights) {
        const one = team.map((id) => (id === 10000007 ? 10000005 : id)).sort();
        const element = one.includes(10000005) ? (travelerElement ?? "") : "";
        const key = [
          run.scheduleId,
          run.difficulty,
          fight,
          one.join("+"),
          element,
        ].join("|");
        fastest.set(
          key,
          Math.min(fastest.get(key) ?? Infinity, seconds ?? Infinity),
        );
      }
    }
    const expected = [...fastest].map(([key, time]) => `${key}|${time}`);
    assert.deepEqual(read(stygian), expected.sort(), `seed ${seed}`);
    assert.deepEqual(
      read(
        shuffled([...stygian, ...stygian]).map((run) => ({
          ...run,
          fights: shuffled(run.fights),
        })),
      ),
      expected.sort(),
      `seed ${seed}, sent twice and shuffled`,
    );
  }
});
