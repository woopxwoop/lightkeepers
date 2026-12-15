/**
 * Run: pnpm exec tsx --test src/lib/investment/goal-sheet-rows.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { goalSheetRows, type SheetRow } from "./investment-build-card.ts";

function sheet(values: Record<string, number>): SheetRow[] {
  return Object.entries(values).map(([key, value]) => ({ key, label: key, value }));
}

const base = { hp: 36380, atk: 1112, def: 800, eleMas: 40, critRate: 88.4, critDMG: 109.6, enerRech: 199.8, heal: 0, hydro_dmg_: 46.6, physical_dmg_: 0 };
const keys = (rows: { key: string }[]) => rows.map((r) => r.key);

describe("goalSheetRows", () => {
  it("HP scaler: HP from main stats, crit, ER and her DMG bonus", () => {
    const rows = goalSheetRows(sheet(base), (k) => ["critRate", "critDMG", "enerRech"].includes(k), ["hp_", "hydro_dmg_", "critDMG_"]);
    assert.deepEqual(keys(rows), ["hp", "critRate", "critDMG", "enerRech", "hydro_dmg_"]);
    assert.deepEqual(rows.filter((r) => r.goal).map((r) => r.key), ["critRate", "critDMG", "enerRech"]);
  });

  it("a DEF goal picks DEF over main-stat hints", () => {
    const rows = goalSheetRows(sheet(base), (k) => k === "def", ["hp_"]);
    assert.ok(keys(rows).includes("def"));
    assert.ok(!keys(rows).includes("hp"));
  });

  it("falls back to ATK when nothing points elsewhere", () => {
    assert.ok(keys(goalSheetRows(sheet(base), () => false, [])).includes("atk"));
  });

  it("shows Elemental Mastery and healing only with real value or a goal", () => {
    assert.ok(!keys(goalSheetRows(sheet(base), () => false, [])).includes("eleMas"));
    assert.ok(keys(goalSheetRows(sheet({ ...base, eleMas: 600 }), () => false, [])).includes("eleMas"));
    assert.ok(keys(goalSheetRows(sheet(base), (k) => k === "eleMas", [])).includes("eleMas"));
    assert.ok(keys(goalSheetRows(sheet({ ...base, heal: 15 }), () => false, [])).includes("heal"));
  });
});
