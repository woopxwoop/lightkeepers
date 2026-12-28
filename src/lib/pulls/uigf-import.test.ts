import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMadeUpId, isMadeUpIdOf } from "./made-up-id.ts";
import { parseUigfText, type ItemLookup } from "./uigf-import.ts";

const ID = "1767323000000000001";
/** What we make of its second and banner. */
const OURS = "176732304500000301";
const OTHER_ID = "1767323000000000002";
const item = (over: object = {}) => ({
  uigf_gacha_type: "301",
  gacha_type: "301",
  item_id: "11501",
  rank_type: "5",
  time: "2026-01-02 03:04:05",
  id: ID,
  ...over,
});
const v4 = (over: object = {}, account: object = {}) =>
  JSON.stringify({
    info: { version: "v4.2" },
    hk4e: [{ uid: "600000001", timezone: -5, list: [item(over)], ...account }],
  });
const v3 = (over: object = {}, info: object = {}) =>
  JSON.stringify({
    info: { uid: "600000001", uigf_version: "v3.0", ...info },
    list: [item(over)],
  });

function pull(text: string, lookup?: ItemLookup) {
  const result = parseUigfText(text, lookup);
  assert.ok(result.ok, JSON.stringify(result));
  return result.accounts[0].pulls[0];
}
function refuses(text: string, message: RegExp) {
  const result = parseUigfText(text);
  assert.ok(!result.ok, "expected a refusal");
  assert.match(result.message, message);
}

describe("parseUigfText", () => {
  it("reads both layouts to the same pull", () => {
    const expected = {
      id: ID,
      banner: "301",
      itemId: "11501",
      rank: 5,
      time: "2026-01-02 03:04:05",
    };
    assert.deepEqual(pull(v4()), expected);
    assert.deepEqual(pull(v3()), expected);
  });

  it("keeps accounts apart and ignores other games", () => {
    const result = parseUigfText(
      JSON.stringify({
        info: { version: "v4.0" },
        hk4e: [
          { uid: 600000001, timezone: -5, list: [item()] },
          { uid: "1800000001", timezone: 8, list: [item({ id: OTHER_ID })] },
          { uid: "700000001", timezone: 1, list: [] },
        ],
        hkrpg: [{ uid: "600000009", timezone: -5, list: [{}] }],
      }),
    );
    assert.ok(result.ok);
    assert.deepEqual(
      result.accounts.map(({ uid, pulls }) => [uid, pulls.map((p) => p.id)]),
      [
        ["600000001", [ID]],
        ["1800000001", [OTHER_ID]],
      ],
    );
  });

  it("counts the second character banner as the first", () => {
    assert.equal(pull(v4({ gacha_type: "400" })).banner, "301");
    assert.equal(
      pull(v3({ gacha_type: "400", uigf_gacha_type: undefined })).banner,
      "301",
    );
  });

  it("moves times to the server's own clock", () => {
    assert.equal(pull(v4({}, { timezone: 8 })).time, "2026-01-01 14:04:05");
    assert.equal(
      pull(v3({}, { region_time_zone: 8 })).time,
      "2026-01-01 14:04:05",
    );
  });

  it("works out a missing rarity, or refuses", () => {
    assert.equal(pull(v4({ rank_type: undefined })).rank, 5);
    const character = { rank_type: undefined, item_id: "10000042" };
    assert.equal(
      pull(v4(character), ({ itemId }) => ({ itemId, rank: 5 })).rank,
      5,
    );
    refuses(v4(character), /rarity/);
    refuses(v4({ rank_type: "2" }), /rarity/);
  });

  it("finds items a 2.2 file only names", () => {
    const named = v3(
      { item_id: undefined, rank_type: undefined, name: "刻晴" },
      { uigf_version: "v2.2" },
    );
    const lookup: ItemLookup = ({ itemId, name }) =>
      !itemId && name === "刻晴" ? { itemId: "10000042", rank: 5 } : undefined;
    const { itemId, rank } = pull(named, lookup);
    assert.deepEqual({ itemId, rank }, { itemId: "10000042", rank: 5 });
    refuses(named, /rarity/);
  });

  it("keeps a pull whose item the tracker didn't know", () => {
    assert.equal(pull(v4({ item_id: "" })).itemId, "");
    assert.equal(pull(v4({ item_id: "Diluc" })).itemId, "");
  });

  it("doesn't keep IDs a tracker made up", () => {
    // From 10^18 up, one number for all, a UID with a counter, a date.
    const madeUp = [
      "1000000000000000001",
      "1612303199999999000",
      "1665723900010000001",
      "600000001000001",
      "202601020304050000",
    ];
    for (const id of madeUp) assert.equal(pull(v4({ id })).id, OURS);
    // The hour the pull was made in, and an account's oldest pulls.
    assert.equal(pull(v4({ id: "1767340800000012345" })).rank, 5);
    const old = { id: "1612303200000012345", time: "2020-10-01 00:00:00" };
    assert.equal(pull(v4(old)).time, old.time);
    // UIGF keeps every ID below the first one for trackers to make up.
    for (const id of ["1000000000000000001", "1612303199999999000"]) {
      assert.equal(isMadeUpId(pull(v4({ ...old, id })).id), true, id);
    }
  });

  it("keeps the order within a ten-pull when it makes up IDs", () => {
    const record = (item_id: string, id: string, second: string) => ({
      ...item({ item_id, id }),
      time: `2026-01-02 03:04:${second}`,
    });
    // One made-up ID is enough to use none of them.
    const oldestFirst = [
      record("11501", "1767323000000000001", "01"),
      record("11502", "1000000000000000002", "05"),
      record("11503", "1000000000000000003", "05"),
    ];
    for (const list of [oldestFirst, oldestFirst.toReversed()]) {
      const result = parseUigfText(v4({}, { list }));
      assert.ok(result.ok);
      const { pulls } = result.accounts[0];
      assert.deepEqual(
        pulls.map((p) => p.itemId),
        ["11501", "11502", "11503"],
      );
      assert.ok(pulls.every((p) => isMadeUpIdOf(p.id, p)));
      const ids = pulls.map((p) => p.id);
      assert.deepEqual(ids, [...ids].sort());
    }
  });

  it("goes by the game's IDs when a whole file is one second", () => {
    const list = [
      item({ item_id: "11501", id: "1767323000000000001" }),
      item({ item_id: "11502", id: "1767323000000000002" }),
      item({ item_id: "11503", id: "1000000000000000001" }),
    ];
    for (const order of [list, list.toReversed()]) {
      const result = parseUigfText(v4({}, { list: order }));
      assert.ok(result.ok);
      assert.deepEqual(
        result.accounts[0].pulls.map((p) => p.itemId),
        ["11501", "11502", "11503"],
      );
    }
  });

  it("refuses the whole file over one bad record", () => {
    refuses(v4({ id: undefined }), /valid ID/);
    refuses(v4({ id: 1767323000000000001 }), /valid ID/);
    refuses(v4({ id: "001" }), /valid ID/);
    refuses(v4({ id: "17673230000000000011" }), /valid ID/);
    refuses(v4({ id: "9223372036854775808" }), /valid ID/);
    refuses(v4({ time: "2026-02-30 00:00:00" }), /valid date/);
    refuses(v4({ time: "2026-01-02" }), /valid date/);
    // Moves to 1999 on the server's clock.
    refuses(v4({ time: "2000-01-01 00:00:00" }, { timezone: 8 }), /valid date/);
    refuses(v4({ uigf_gacha_type: "600" }), /don't know/);
    refuses(v4({ uigf_gacha_type: "302" }), /two different banners/);
    refuses(v4({ uid: "600000002" }), /different accounts/);
    refuses(v4({}, { uid: "123" }), /valid UID/);
    refuses(v4({}, { uid: "1000000001" }), /valid UID/);
    refuses(v4({}, { timezone: undefined }), /time zone/);
    refuses(v4({}, { list: undefined }), /no list/);
  });

  it("refuses files it can't use", () => {
    refuses("{", /isn't a UIGF file/);
    refuses("[]", /isn't a UIGF file/);
    refuses(v3({}, { uigf_version: "v2.1" }), /version/);
    refuses(JSON.stringify({ info: { version: "v5.0" } }), /version/);
    refuses(JSON.stringify({ info: { version: "v4.0" } }), /no Genshin/);
    refuses(" ".repeat(10 * 1024 * 1024 + 1), /too large/);
  });
});
