import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import {
  battleTeamsUpload,
  type BattleTeamsUpload,
} from "#lib/boards/battle-teams.js";
import {
  MAX_TEAMS,
  teamKey,
  writeBattleTeams,
} from "#lib/server/battle-teams-store.js";

const upload = (
  change: Partial<BattleTeamsUpload> = {},
): BattleTeamsUpload => ({
  server: "os_usa",
  readAt: "2026-12-09T00:00:00.000Z",
  owned: [11, 12],
  teams: [
    {
      mode: "stygian",
      scheduleId: "1",
      difficulty: 5,
      stage: 1,
      part: 0,
      team: [11],
      travelerElement: "",
      result: null,
      seconds: 74,
    },
  ],
  seasons: [
    { mode: "stygian", scheduleId: "1", closes: "2026-12-10T00:00:00.000Z" },
  ],
  unknownSeasons: [],
  wins: { theater: [], abyss: [] },
  ...change,
});

function fakePool(
  options: {
    schedule?: string;
    recordAt?: string;
    owned?: number[] | null;
    readAt?: string;
    teams?: number;
    used?: number[];
    /** Characters the site knows. */
    known?: number[];
  } = {},
) {
  const log: string[] = [];
  let teams: { team_key: string; best_seconds: number | null }[] = [];
  let lists:
    { record?: unknown; owned_character_ids: number[] | null }[] | undefined;
  return {
    log,
    /** The owned lists written, or undefined when none were. */
    lists: () => lists,
    teams: () => teams,
    connect: async () => ({
      async query(text: string, values?: unknown[]) {
        const sql = text.trim();
        log.push(/^INSERT INTO \S+|^\w+/.exec(sql)![0]);
        if (sql.startsWith("INSERT INTO public.user_battle_records"))
          lists = JSON.parse(String(values![2]));
        if (sql.includes("FROM public.characters"))
          // `pg` returns bigint as text.
          return {
            rows: (options.known ?? [11, 12, 13]).map((id) => ({
              game_id: String(id),
            })),
          };
        if (sql.startsWith("INSERT INTO public.user_battle_teams"))
          teams = JSON.parse(String(values![2]));
        if (sql.includes("count(*)"))
          return { rows: [{ teams: options.teams ?? 1 }] };
        if (sql.includes("array_agg"))
          return {
            rows: [
              {
                server: "os_usa",
                mode: "stygian",
                schedule_id: options.schedule ?? "1",
                characters: (options.used ?? [11]).map(String),
              },
            ],
          };
        if (sql.includes("FROM public.user_battle_records"))
          return {
            rows:
              options.owned === undefined
                ? []
                : [
                    {
                      server: "os_usa",
                      mode: "stygian",
                      // `pg` returns bigint as text.
                      schedule_id: options.schedule ?? "1",
                      record_read_at: options.recordAt,
                      owned_character_ids: options.owned,
                      owned_read_at: options.readAt
                        ? new Date(options.readAt)
                        : null,
                    },
                  ],
          };
        return { rows: [] };
      },
      release: () => log.push("release"),
    }),
  };
}

it("adds teams and the season's owned characters in one transaction", async () => {
  const pool = fakePool();
  await writeBattleTeams(pool, "u1", upload());
  assert.deepEqual(pool.log, [
    "BEGIN",
    "SET",
    "SELECT",
    "SELECT",
    "INSERT INTO public.teams",
    "INSERT INTO public.team_characters",
    "INSERT INTO public.user_battle_teams",
    "SELECT",
    "SELECT",
    "SELECT",
    "INSERT INTO public.user_battle_records",
    "COMMIT",
    "release",
  ]);
  assert.deepEqual(pool.lists()![0]!.owned_character_ids, [11, 12]);
});

it("makes team keys as the pipeline does", () => {
  assert.equal(
    teamKey([10000022, 10000023, 10000032, 10000128]),
    "c96bd9902adc9008b3550abe34b3e4a492b2b1a51a17c661674dc04e7071191b",
  );
});

it("leaves out teams with a character the site doesn't know", async () => {
  const [team] = upload().teams;
  const mixed = upload({
    teams: [
      { ...team!, team: [11, 99] },
      { ...team!, stage: 2 },
    ],
  });
  const pool = fakePool();
  assert.deepEqual(await writeBattleTeams(pool, "u1", mixed), {
    saved: 1,
    unknownCharacters: [99],
  });
  assert.deepEqual(
    pool.teams().map((t) => t.team_key),
    [teamKey([11])],
  );

  const none = fakePool({ known: [] });
  assert.deepEqual(await writeBattleTeams(none, "u1", upload()), {
    saved: 0,
    unknownCharacters: [11],
  });
  assert.deepEqual(none.teams(), []);
  assert.equal(none.lists(), undefined);
});

it("leaves an old season's owned characters alone", async () => {
  const old = { readAt: "2026-12-30T00:00:00.000Z" };
  const stored = fakePool({ owned: [11, 99] });
  await writeBattleTeams(stored, "u1", upload(old));
  assert.equal(stored.lists(), undefined);

  const none = fakePool();
  await writeBattleTeams(none, "u1", upload(old));
  assert.equal(none.lists(), undefined);
});

it("keeps the stored list when none was sent", async () => {
  const pool = fakePool({ owned: [11, 99] });
  await writeBattleTeams(pool, "u1", upload({ owned: null }));
  assert.equal(pool.lists(), undefined);
});

it("drops a list that lacks a character used", async () => {
  const pool = fakePool({ owned: [99] });
  await writeBattleTeams(pool, "u1", upload({ owned: [12] }));
  assert.deepEqual(pool.lists()![0]!.owned_character_ids, null);
});

it("keeps the stored list when the new one lacks an earlier team's character", async () => {
  const pool = fakePool({ owned: [11, 12, 13], used: [11, 13] });
  await writeBattleTeams(pool, "u1", upload({ owned: [11, 12] }));
  assert.equal(pool.lists(), undefined);
});

it("keeps a list read later than one that arrives late", async () => {
  const pool = fakePool({ owned: [11, 99], readAt: "2026-12-09T12:00:00Z" });
  await writeBattleTeams(pool, "u1", upload());
  assert.equal(pool.lists(), undefined);
});

it("saves Theater teams without a list of owned characters", async () => {
  const [team] = upload().teams;
  const pool = fakePool();
  const theater = upload({
    teams: [{ ...team!, mode: "theater", result: 1 }],
    seasons: [{ mode: "theater", scheduleId: "1", closes: null }],
  });
  assert.equal((await writeBattleTeams(pool, "u1", theater)).saved, 1);
  assert.equal(pool.teams().length, 1);
  assert.equal(pool.lists(), undefined);
});

it("undoes the upload past the limit", async () => {
  await writeBattleTeams(fakePool({ teams: MAX_TEAMS }), "u1", upload());
  const pool = fakePool({ teams: MAX_TEAMS + 1 });
  await assert.rejects(
    writeBattleTeams(pool, "u1", upload()),
    (err: { status?: number }) => err.status === 400,
  );
  assert.deepEqual(pool.log.slice(-2), ["ROLLBACK", "release"]);
});

it("does nothing when every season is unknown", async () => {
  const pool = fakePool();
  await writeBattleTeams(pool, "u1", upload({ teams: [], seasons: [] }));
  assert.deepEqual(pool.log, []);
});

it("keeps only the latest whole menu read independently of owned lists", async () => {
  const { int } = prng(440);
  for (let i = 0; i < Number(process.env.FUZZ_RUNS ?? 100); i++) {
    const time = (n: number) =>
      new Date(Date.UTC(2027, 0, 1, 0, 0, n)).toISOString();
    const old = int(5),
      next = int(5),
      duplicate = int(2),
      seconds = 1 + int(200);
    const run = {
      scheduleId: 5269012,
      difficulty: 5,
      fights: [{ fight: 2, team: [10000025], seconds }],
    };
    const data = battleTeamsUpload(
      {
        version: 2,
        server: "os_usa",
        readAt: time(next),
        stygian: duplicate ? [run, { ...run, difficulty: 4 }] : [run],
      },
      [],
    );
    const pool = fakePool({
      known: [10000025],
      owned: null,
      recordAt: time(old),
      schedule: "5269012",
    });
    await writeBattleTeams(pool, "u1", data);
    assert.deepEqual(
      pool.lists()?.[0]?.record,
      next <= old
        ? undefined
        : {
            kind: "stygian-v1",
            readAt: time(next),
            run: duplicate
              ? null
              : {
                  difficulty: 5,
                  fights: [
                    {
                      stage: 2,
                      team: [10000025],
                      travelerElement: "",
                      seconds,
                    },
                  ],
                },
          },
    );
  }
});
