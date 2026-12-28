import assert from "node:assert/strict";
import { it } from "node:test";
import { loadPullItems, pullItemLookup } from "./pull-items.ts";
import { parseUigfText } from "./uigf-import.ts";

const KEQING = {
  game_id: 10000042,
  name_id: "Keqing",
  name: "Keqing",
  rarity: 5,
};

it("finds items by ID, English name or Chinese name", async () => {
  const items = await loadPullItems([KEQING]);
  const lookup = await pullItemLookup(items);
  const keqing = { itemId: "10000042", rank: 5 };
  assert.deepEqual(lookup({ itemId: "10000042", name: "" }), keqing);
  assert.deepEqual(lookup({ itemId: "", name: "Keqing" }), keqing);
  assert.deepEqual(lookup({ itemId: "", name: "刻晴" }), keqing);
  assert.deepEqual(lookup({ itemId: "", name: "Staff of Homa" }), {
    itemId: "13501",
    rank: 5,
  });
  assert.equal(lookup({ itemId: "", name: "?" }), undefined);
  assert.equal(items.get("13501")?.art, "UI_Gacha_EquipIcon_Pole_Homa");
});

it("reads a 2.2 file that names items only in Chinese", async () => {
  const lookup = await pullItemLookup(await loadPullItems([KEQING]));
  const file = JSON.stringify({
    info: { uid: "100000001", uigf_version: "v2.2", lang: "zh-cn" },
    list: ["刻晴", "护摩之杖"].map((name, i) => ({
      uigf_gacha_type: "200",
      gacha_type: "200",
      name,
      time: "2022-08-01 12:00:00",
      id: `165932640000000000${i}`,
    })),
  });
  const read = parseUigfText(file, lookup);
  assert.ok(read.ok, JSON.stringify(read));
  assert.deepEqual(
    read.accounts[0].pulls.map(({ itemId, rank }) => [itemId, rank]),
    [
      ["10000042", 5],
      ["13501", 5],
    ],
  );
});
