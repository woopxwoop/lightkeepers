import assert from "node:assert/strict";
import { test } from "node:test";

import {
  battleChronicleImportPayload,
  chronicleRequestAccount,
  decodeBattleChronicle,
  decodeObservedBattleChronicle,
} from "#lib/boards/battle-chronicle.js";

test("the preview projects a saved refresh onto the allowed import fields", () => {
  const result = battleChronicleImportPayload({
    profile: "synthetic-cookie",
    server: "os_usa",
    abyss: { mode: "abyss", seasons: [] },
    theater: {
      mode: "theater",
      seasons: [
        {
          scheduleId: "32",
          difficultyId: 5,
          stellas: 1,
          fights: [
            {
              act: 1,
              tarotBout: null,
              stella: true,
              enemies: ["Ruin Hunter"],
              team: [11],
              buffs: "synthetic-cookie",
            },
          ],
        },
      ],
    },
    stygian: {
      mode: "stygian",
      seasons: [
        {
          scheduleId: "201",
          difficulty: 5,
          bosses: [
            {
              monsterId: 1,
              enemy: "Boss",
              team: [12],
              nickname: "synthetic-cookie",
            },
          ],
        },
      ],
    },
  });
  assert.deepEqual(result.stygian.seasons, [
    {
      scheduleId: "201",
      difficulty: 5,
      bosses: [{ monsterId: 1, enemy: "Boss", team: [12] }],
    },
  ]);
  assert.deepEqual(result.theater.seasons[0].fights, [
    {
      act: 1,
      tarotBout: null,
      stella: true,
      enemies: ["Ruin Hunter"],
      team: [11],
    },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /synthetic-cookie/);
  assert.throws(
    () => battleChronicleImportPayload({ ...result, theater: result.stygian }),
    /Incorrect mode/,
  );
  assert.equal(result.server, "os_usa");
  for (const server of [undefined, "800000001"]) {
    assert.throws(
      () => battleChronicleImportPayload({ ...result, server }),
      /Unknown game server/,
    );
  }
  // The server reads the id back as text, so both forms have the same limit.
  for (const scheduleId of [1e15, "1000000000000000"]) {
    const abyss = { mode: "abyss", seasons: [{ scheduleId, floors: [] }] };
    assert.throws(
      () => battleChronicleImportPayload({ ...result, abyss }),
      /at most 15 digits/,
    );
  }
});

test("stores both twins as one Traveler, with the element when reported", () => {
  const stygian = (id: number, element?: string) => {
    const decoded = decodeBattleChronicle("stygian", {
      retcode: 0,
      data: {
        data: [
          {
            schedule: { schedule_id: 201 },
            single: {
              has_data: true,
              best: { difficulty: 5 },
              challenge: [
                {
                  monster: { monster_id: 1, name: "Boss" },
                  teams: [
                    { avatar_id: 12, element: "Cryo" },
                    { avatar_id: id, element },
                  ],
                },
              ],
            },
          },
        ],
      },
    });
    const saved = battleChronicleImportPayload({
      server: "os_usa",
      abyss: {
        mode: "abyss",
        seasons: [
          {
            scheduleId: "101",
            floors: [
              {
                floor: 12,
                chambers: [
                  {
                    chamber: 1,
                    stars: 3,
                    maxStars: 3,
                    halves: [{ half: 1, team: [10000007] }],
                  },
                ],
              },
            ],
          },
        ],
      },
      theater: { mode: "theater", seasons: [] },
      stygian: decoded,
    });
    assert.deepEqual(saved.stygian, decoded);
    assert.deepEqual(
      saved.abyss.seasons[0].floors[0].chambers[0].halves[0].team,
      [10000005],
    );
    return saved.stygian.seasons[0].bosses[0];
  };

  const pyro = {
    monsterId: 1,
    enemy: "Boss",
    team: [12, 10000005],
    travelerElement: "Pyro",
  };
  assert.deepEqual(stygian(10000007, "Pyro"), pyro);
  assert.deepEqual(stygian(10000005, "Pyro"), pyro);
  assert.deepEqual(stygian(10000005, "None"), {
    monsterId: 1,
    enemy: "Boss",
    team: [12, 10000005],
  });
  assert.deepEqual(stygian(13, "Pyro"), {
    monsterId: 1,
    enemy: "Boss",
    team: [12, 13],
  });
});

test("reads the account from a Chronicle request to a known server", () => {
  const api = "https://sg-public-api.hoyolab.com/game_record/genshin/api/x";
  assert.deepEqual(
    chronicleRequestAccount(`${api}?role_id=800000001&server=os_asia`),
    { server: "os_asia", uid: "800000001" },
  );
  for (const query of ["", "?server=os_asia", "?role_id=1&server=other"]) {
    assert.equal(chronicleRequestAccount(api + query), undefined, query);
  }
});

test("retains only normalized records from responses containing unrelated data", () => {
  const secret = "test-cookie-should-never-leave-the-browser";
  const response = {
    retcode: 0,
    headers: { cookie: secret },
    data: {
      schedule_id: 101,
      uid: secret,
      floors: [
        {
          index: 12,
          levels: [
            {
              index: 1,
              star: 3,
              max_star: 3,
              battles: [
                {
                  index: 1,
                  avatars: [{ id: 12, name: secret, token: secret }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
  const decoded = decodeObservedBattleChronicle(response);
  assert.deepEqual(decoded, {
    mode: "abyss",
    seasons: [
      {
        scheduleId: "101",
        floors: [
          {
            floor: 12,
            chambers: [
              {
                chamber: 1,
                stars: 3,
                maxStars: 3,
                halves: [{ half: 1, team: [12] }],
              },
            ],
          },
        ],
      },
    ],
  });
  assert.doesNotMatch(JSON.stringify(decoded), /cookie|token|uid|test-cookie/i);
});

test("recognizes Chronicle detail responses and ignores summaries and errors", () => {
  const observed = (data: unknown) =>
    decodeObservedBattleChronicle({ retcode: 0, data });

  assert.equal(observed({ schedule_id: 100, floors: [] })?.mode, "abyss");
  assert.equal(
    observed({ data: [{ single: { has_data: false }, mp: {} }] })?.mode,
    "stygian",
  );
  assert.equal(
    observed({
      data: [{ has_data: false, has_detail_data: false }],
      tarot_card_state: {},
    })?.mode,
    "theater",
  );
  assert.equal(
    observed({
      data: [{ has_data: true, has_detail_data: false }],
      tarot_card_state: {},
    }),
    undefined,
  );
  assert.equal(observed({ data: [] }), undefined);
  assert.equal(observed({ data: [{ unrelated: true }] }), undefined);
  assert.equal(
    decodeObservedBattleChronicle({ retcode: 1, data: { floors: [] } }),
    undefined,
  );
});

test("waits past the Stygian summary, which has bosses but no teams", () => {
  const response = (...teams: { avatar_id: number }[][]) => ({
    retcode: 0,
    data: {
      data: [
        {
          schedule: { schedule_id: 201 },
          single: {
            has_data: true,
            best: { difficulty: 5 },
            challenge: teams.map((team, index) => ({
              monster: { monster_id: index + 1, name: "Boss" },
              teams: team,
            })),
          },
          mp: { has_data: false },
        },
      ],
    },
  });
  assert.equal(decodeObservedBattleChronicle(response([], [])), undefined);
  assert.deepEqual(
    decodeObservedBattleChronicle(response([{ avatar_id: 11 }], [])),
    {
      mode: "stygian",
      seasons: [
        {
          scheduleId: "201",
          difficulty: 5,
          bosses: [{ monsterId: 1, enemy: "Boss", team: [11] }],
        },
      ],
    },
  );
});

test("decodes exact Abyss lineups and stars without filling in unreported chambers", () => {
  assert.deepEqual(
    decodeBattleChronicle("abyss", {
      retcode: 0,
      data: {
        schedule_id: 101,
        floors: [
          {
            index: 12,
            levels: [
              {
                index: 1,
                star: 2,
                max_star: 3,
                battles: [
                  {
                    index: 1,
                    timestamp: 123,
                    avatars: [{ id: 11 }, { id: 12 }],
                  },
                  {
                    index: 2,
                    timestamp: 234,
                    avatars: [{ id: 21 }, { id: 22 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    }),
    {
      mode: "abyss",
      seasons: [
        {
          scheduleId: "101",
          floors: [
            {
              floor: 12,
              chambers: [
                {
                  chamber: 1,
                  stars: 2,
                  maxStars: 3,
                  halves: [
                    { half: 1, team: [11, 12] },
                    { half: 2, team: [21, 22] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  );
});

test("keeps separate Theater fights that share an act, including Tarot bouts", () => {
  assert.deepEqual(
    decodeBattleChronicle("theater", {
      retcode: 0,
      data: {
        data: [
          { has_detail_data: false, detail: null },
          {
            has_detail_data: true,
            schedule: { schedule_id: 32 },
            detail: {
              detail_stat: { difficulty_id: 5, medal_num: 2 },
              rounds_data: [
                {
                  round_id: 10,
                  is_tarot: false,
                  is_get_medal: true,
                  enemies: [{ name: "Enemy 11", level: 100 }],
                  avatars: [{ avatar_id: 11 }],
                },
                {
                  round_id: 10,
                  is_tarot: true,
                  tarot_serial_no: 1,
                  is_get_medal: false,
                  enemies: [{ name: "Enemy 12", level: 100 }],
                  avatars: [{ avatar_id: 12 }],
                },
                {
                  round_id: 10,
                  is_tarot: true,
                  tarot_serial_no: 2,
                  is_get_medal: true,
                  enemies: [{ name: "Enemy 13", level: 100 }],
                  avatars: [{ avatar_id: 13 }],
                },
              ],
            },
          },
        ],
      },
    }),
    {
      mode: "theater",
      seasons: [
        {
          scheduleId: "32",
          difficultyId: 5,
          stellas: 2,
          fights: [
            {
              act: 10,
              tarotBout: null,
              stella: true,
              enemies: ["Enemy 11"],
              team: [11],
            },
            {
              act: 10,
              tarotBout: 1,
              stella: false,
              enemies: ["Enemy 12"],
              team: [12],
            },
            {
              act: 10,
              tarotBout: 2,
              stella: true,
              enemies: ["Enemy 13"],
              team: [13],
            },
          ],
        },
      ],
    },
  );
});

test("decodes solo Stygian teams by boss and skips seasons with no solo record", () => {
  assert.deepEqual(
    decodeBattleChronicle("stygian", {
      retcode: 0,
      data: {
        data: [
          { single: { has_data: false, best: null, challenge: [] } },
          {
            schedule: { schedule_id: "5269013" },
            single: {
              has_data: true,
              best: { difficulty: 5, second: 321 },
              challenge: [
                {
                  monster: { monster_id: 103, name: "Boss" },
                  second: 120,
                  teams: [{ avatar_id: 11 }],
                },
                {
                  monster: { monster_id: 101, name: "Boss" },
                  second: 88,
                  teams: [{ avatar_id: 12 }],
                },
                {
                  monster: { monster_id: 105, name: "Boss" },
                  second: 113,
                  teams: [{ avatar_id: 13 }],
                },
              ],
            },
          },
        ],
      },
    }),
    {
      mode: "stygian",
      seasons: [
        {
          scheduleId: "5269013",
          difficulty: 5,
          bosses: [
            { monsterId: 103, enemy: "Boss", team: [11] },
            { monsterId: 101, enemy: "Boss", team: [12] },
            { monsterId: 105, enemy: "Boss", team: [13] },
          ],
        },
      ],
    },
  );
});

test("rejects an error response or payload from a different mode", () => {
  assert.throws(
    () => decodeBattleChronicle("abyss", { retcode: 1 }),
    /successful response/,
  );
  assert.throws(
    () =>
      decodeBattleChronicle("theater", { retcode: 0, data: { floors: [] } }),
    /Expected a list at data\.data/,
  );
});
