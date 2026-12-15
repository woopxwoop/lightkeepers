import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildKitIndex,
  groupKitIndex,
  passiveKindLabel,
} from "#lib/characters/kit-index.js";

const kit = {
  skills: [
    { id: 1, type: "normal" },
    { id: 2, type: "skill" },
    { id: 3, type: "burst" },
  ],
  passives: [
    { id: 11, unlock: 1, kind: "passive" },
    { id: 12, unlock: 4, kind: "passive" },
    { id: 13, unlock: 0, kind: "passive" },
    { id: 14, unlock: 0, kind: "hexerei" },
  ],
  constellations: [
    { id: 21, index: 1 },
    { id: 26, index: 6 },
  ],
} as unknown as Parameters<typeof buildKitIndex>[0];

describe("buildKitIndex", () => {
  it("uses shorthand chips with spelled-out titles", () => {
    const index = buildKitIndex(kit);
    assert.deepEqual(
      index.map((e) => `${e.label}|${e.title}`),
      [
        "NA|Normal Attack",
        "E|Elemental Skill",
        "Q|Elemental Burst",
        "A1|Ascension 1",
        "A4|Ascension 4",
        "Util|Utility",
        "Hex|Hexerei",
        "C1|Constellation 1",
        "C6|Constellation 6",
      ],
    );
    assert.equal(index[0].id, "kit-S1");
    assert.equal(index[3].id, "kit-P11");
    assert.equal(index[7].id, "kit-T21");
  });

  it("groups consecutive entries", () => {
    assert.deepEqual(
      groupKitIndex(buildKitIndex(kit)).map((g) => [g.group, g.entries.length]),
      [
        ["Talents", 3],
        ["Passives", 4],
        ["Constellations", 2],
      ],
    );
  });
});

describe("passiveKindLabel", () => {
  it("names Polestar Field passives", () => {
    assert.equal(passiveKindLabel({ unlock: 0, kind: "polestar" }), "Polestar Field");
  });
});
