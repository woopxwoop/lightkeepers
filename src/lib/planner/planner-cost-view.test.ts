import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  characterExpBooks,
  formatCount,
  weaponExpOres,
} from "./planner-cost-view.ts";
import type { UpgradeCostsCatalog } from "../types/upgrade-costs.ts";

const catalog: UpgradeCostsCatalog = {
  characters: [],
  weapons: [],
  materials: {},
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: {},
    avatarExpItems: [
      { id: 104001, count: 0, exp: 1000 },
      { id: 104003, count: 0, exp: 20000 },
    ],
    weaponExpItems: [
      { id: 104011, count: 0, exp: 400 },
      { id: 104013, count: 0, exp: 10000 },
    ],
  },
};

describe("planner cost view", () => {
  it("characterExpBooks / weaponExpOres split EXP into items", () => {
    assert.deepEqual(characterExpBooks(0, catalog), []);
    assert.deepEqual(characterExpBooks(41500, catalog), [
      { id: 104003, count: 2 },
      { id: 104001, count: 2 },
    ]);
    assert.deepEqual(weaponExpOres(-1, catalog), []);
    assert.deepEqual(weaponExpOres(10100, catalog), [
      { id: 104013, count: 1 },
      { id: 104011, count: 1 },
    ]);
  });

  it("formatCount groups thousands", () => {
    assert.equal(formatCount(1234567), "1,234,567");
  });
});
