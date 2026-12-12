import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { InventoryArtifact, InventoryWeapon } from "../definitions.ts";
import {
  artifactRows,
  inventoryFilterRows,
  inventoryRequestedRow,
  weaponRows,
} from "./inventory-view.ts";

function artifact(over: Partial<InventoryArtifact>): InventoryArtifact {
  return {
    setKey: "EmblemOfSeveredFate",
    slotKey: "flower",
    level: 20,
    rarity: 5,
    mainStatKey: "hp",
    location: "",
    lock: false,
    substats: [],
    ...over,
  };
}

function weapon(over: Partial<InventoryWeapon>): InventoryWeapon {
  return {
    key: "SkywardHarp",
    level: 90,
    ascension: 6,
    refinement: 1,
    location: "",
    lock: false,
    ...over,
  };
}

const info = (key: string) =>
  key === "SkywardHarp"
    ? { stars: 5, type: "Bow" }
    : key === "SapwoodBlade"
      ? { stars: 4, type: "Sword" }
      : { stars: null, type: null };

describe("artifactRows", () => {
  it("sorts by rarity, level, set, then slot order", () => {
    const rows = artifactRows([
      artifact({ rarity: 4 }),
      artifact({ level: 0 }),
      artifact({ setKey: "NoblesseOblige" }),
      artifact({ slotKey: "circlet" }),
      artifact({ slotKey: "plume" }),
    ]);
    assert.deepEqual(
      rows.map((row) => row.id),
      [4, 3, 2, 1, 0],
    );
  });
});

describe("weaponRows", () => {
  it("sorts by rarity then level, with unknown weapons last", () => {
    const rows = weaponRows(
      [
        weapon({ key: "Unknown" }),
        weapon({ key: "SapwoodBlade" }),
        weapon({ level: 1 }),
        weapon({}),
      ],
      info,
    );
    assert.deepEqual(
      rows.map((row) => row.id),
      [3, 2, 1, 0],
    );
    assert.equal(rows[3].group, "");
  });
});

describe("inventoryFilterRows", () => {
  const rows = artifactRows([
    artifact({ location: "Yelan" }),
    artifact({}),
    artifact({ slotKey: "sands" }),
  ]);

  it("narrows by slot and by not equipped", () => {
    assert.equal(inventoryFilterRows(rows, null, false).length, 3);
    assert.equal(inventoryFilterRows(rows, "flower", false).length, 2);
    assert.deepEqual(
      inventoryFilterRows(rows, "flower", true).map((row) => row.id),
      [1],
    );
  });

  it("finds the requested row only while it is showing", () => {
    assert.equal(inventoryRequestedRow(rows, "0")?.id, 0);
    const spare = inventoryFilterRows(rows, null, true);
    assert.equal(inventoryRequestedRow(spare, "0"), null);
    assert.equal(inventoryRequestedRow(rows, null), null);
  });
});
