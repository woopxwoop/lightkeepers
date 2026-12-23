/**
 * GOOD must preserve inventory and progress, regardless of file order, and
 * bound untrusted input.
 *
 * Left out on purpose, because the importer is meant to do this:
 * - a file with no characters is refused, even if it lists weapons;
 * - a weapon located at a character marks that character owned, so gear left
 *   on an unowned character brings them back;
 * - an empty `unactivatedSubstats` list is dropped, as the server does.
 * Also not covered: one character listed twice with the same level and
 * constellation but different talents. The first one wins.
 *
 * Replay with FUZZ_SEED, sample with FUZZ_RUNS, count failures with FUZZ_COUNT=1.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import bases from "../data/character-bases.json" with { type: "json" };
import type {
  CharacterOwned,
  InventoryWeapon,
  InventoryArtifact,
} from "../definitions.ts";
import { prng } from "../testing/prng.ts";
import {
  MAX_LEVEL,
  MAX_ASCENSION,
  MAX_TALENT,
} from "../planner/upgrade-costs.ts";
import {
  MAX_CONSTELLATION,
  MAX_REFINEMENT,
  MAX_WEAPON_KEY_LENGTH,
} from "./roster-progress.ts";
import * as inv from "./roster-inventory.ts";
import { knownTravelerElements } from "./traveler-elements.ts";
import { serializeGoodDocument } from "./good-export.ts";
import { parseGoodText, applyGoodRoster } from "./good-import.ts";

const seeds = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from(
      { length: Number(process.env.FUZZ_RUNS ?? 1000) },
      (_, i) => i + 1,
    );
function fuzz(name: string, check: (rng: ReturnType<typeof prng>) => void) {
  it(name, () => {
    let failures = 0;
    for (const seed of seeds) {
      try {
        check(prng(seed));
      } catch (error) {
        if (!process.env.FUZZ_COUNT)
          throw new Error(`FUZZ_SEED=${seed} ${name}`, { cause: error });
        if (!failures++) console.error("first failure", seed, error);
      }
    }
    if (process.env.FUZZ_COUNT)
      console.log(name, failures, "failures in", seeds.length);
  });
}

function parse(value: unknown) {
  const result = parseGoodText(JSON.stringify(value));
  assert.ok(result.ok, JSON.stringify(value).slice(0, 240));
  return result;
}
type Input = {
  roster: CharacterOwned[];
  weapons: InventoryWeapon[];
  artifacts: InventoryArtifact[];
};
function round(input: Input) {
  const { characters, weapons, artifacts } = parse(
    serializeGoodDocument(input),
  );
  assert.deepEqual(weapons, input.weapons);
  assert.deepEqual(artifacts, input.artifacts);
  const roster = applyGoodRoster(input.roster, characters);
  for (const [i, row] of roster.entries())
    assert.deepEqual(row, input.roster[i]);
  return { roster, weapons, artifacts };
}

const names = Object.entries(bases).filter(([key]) => key !== "Traveler");
const coverage = { shared: 0, empty: 0, zero: 0, explicitFalse: 0, absent: 0 };
const elements = ["Anemo", "Geo", "Electro", "Hydro", "Pyro", "Dendro"];
fuzz(
  "inventory, ownership, shared gear and progress survive two trips",
  ({ int }) => {
    const bit = () => !!int(2);
    const weapon = () => ({
      key: bit() ? "DullBlade" : "FavoniusSword",
      level: 1 + int(MAX_LEVEL),
      ascension: int(7),
      refinement: 1 + int(5),
    });
    const weapons: InventoryWeapon[] = [];
    const roster: CharacterOwned[] = [];
    const pool = names.slice();
    const kits = elements.slice();
    const sex = bit() ? "PlayerBoy" : "PlayerGirl";
    const size = 2 + int(6);
    for (let i = 0; i < size; i++) {
      const [location, { name, name_id }] =
        i === 0
          ? (["Traveler", bases.Traveler] as const)
          : pool.splice(int(pool.length), 1)[0]!;
      const isOwned = !i || bit();
      const equipped = isOwned && (!i || bit()) ? weapon() : null;
      if (equipped) weapons.push({ ...equipped, location, lock: bit() });
      const progress = isOwned
        ? {
            level: 1 + int(MAX_LEVEL),
            ascension: int(7),
            constellation: int(7),
            talents: {
              normal: 1 + int(10),
              skill: 1 + int(10),
              burst: 1 + int(10),
            },
            weapon: equipped,
          }
        : null;
      // Include the catalog's bare Traveler row as well as element-specific kits.
      const count = i || !int(4) ? 1 : 2 + int(5);
      if (count > 1) coverage.shared++;
      for (let j = 0; j < count; j++) {
        const element =
          i || (count === 1 && bit())
            ? null
            : kits.splice(int(kits.length), 1)[0]!;
        roster.push({
          name,
          name_id: i ? name_id : count === 1 ? sex : sex + "-" + element,
          element,
          isOwned,
          // A file names the element, so the one Traveler entry keeps it.
          progress:
            !i && count === 1 && element ? { ...progress, element } : progress,
        } as CharacterOwned);
      }
    }
    weapons.splice(int(weapons.length + 1), 0, {
      ...weapon(),
      location: "",
      lock: bit(),
    });
    const stat = () => ({
      key: "hp",
      value: int(1000) / 10,
      ...(bit() ? { initialValue: int(3) } : {}),
    });
    const artifacts: InventoryArtifact[] = Array.from(
      { length: 1 + int(6) },
      () => ({
        setKey: "GladiatorsFinale",
        slotKey: inv.INVENTORY_ARTIFACT_SLOTS[int(5)]!,
        level: int(21),
        rarity: 1 + int(5),
        mainStatKey: "hp",
        location: weapons[int(weapons.length)]!.location,
        lock: bit(),
        substats: Array.from({ length: int(7) }, stat),
        ...(bit() ? { astralMark: bit() } : {}),
        ...(bit() ? { elixirCrafted: bit() } : {}),
        ...(bit() ? { totalRolls: int(10) } : {}),
        // The validator and importer omit empty optional arrays.
        ...(bit()
          ? { unactivatedSubstats: Array.from({ length: 1 + int(4) }, stat) }
          : {}),
      }),
    );
    for (const a of artifacts) {
      if (!a.substats.length) coverage.empty++;
      if (a.totalRolls === 0) coverage.zero++;
      if (a.astralMark === false) coverage.explicitFalse++;
      if (a.astralMark === undefined) coverage.absent++;
    }
    const input = { roster, weapons, artifacts };
    const doc = serializeGoodDocument(input);
    assert.deepEqual(
      doc.characters
        ?.filter((c) => c.key.startsWith("Traveler"))
        .map((c) => c.key),
      roster
        .filter((r) => r.name === "Traveler")
        .map((r) => "Traveler" + (r.element ?? "")),
    );
    for (const row of roster.filter(
      (r) => r.isOwned && r.name !== "Traveler",
    )) {
      const key = names.find(([, v]) => v.name_id === row.name_id)![0];
      assert.ok(
        doc.characters?.some((c) => c.key === key),
        key,
      );
    }
    const first = round(input);
    assert.deepEqual(round(first), first);
  },
);
fuzz(
  "shuffling preserves progress and selects the most advanced duplicate",
  ({ int }) => {
    const level = 2 + int(89);
    const best = {
      key: "Amber",
      level,
      constellation: 1 + int(6),
      ascension: int(7),
      talent: { auto: 1 + int(10), skill: 1 + int(10), burst: 1 + int(10) },
    };
    const characters = [
      best,
      { key: "Amber", level: level - 1, constellation: 6 },
      { key: "Amber", level, constellation: 0 },
      { key: "Qiqi", level: 1 + int(90) },
    ];
    const weapons = ["Amber", "Amber", "Qiqi", "", "Unknown"].map(
      (location, i) => ({ location, key: "Sword" + i }),
    );
    function progress() {
      const rows = parse({ format: "GOOD", characters, weapons }).characters;
      assert.equal(rows.get("Amber")?.constellation, best.constellation);
      assert.equal(rows.get("Amber")?.level, level);
      return new Map([...rows].map(([k, { weapon, ...p }]) => [k, p]));
    }
    const before = progress();
    for (const rows of [characters, weapons]) {
      for (let i = rows.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [rows[i], rows[j]] = [rows[j]!, rows[i]!];
      }
    }
    assert.deepEqual(progress(), before);
  },
);
function range(value: number, min: number, max: number) {
  assert.ok(
    Number.isInteger(value) && value >= min && value <= max,
    `${value} outside ${min}..${max}`,
  );
}
fuzz("hostile JSON never throws or escapes import bounds", ({ int }) => {
  const junk = [
    undefined,
    null,
    false,
    true,
    -1e90,
    1e200,
    -5.2,
    "NaN",
    "Infinity",
    "9999",
    "",
    "x".repeat(100),
    { toString: null },
    [[{ value: [] }]],
    "__proto__",
    int(100),
  ];
  const bad = () => junk[int(junk.length)];
  const key = () => (int(2) ? "Unknown" : bad());
  const row = () => ({
    key: key(),
    location: key(),
    level: bad(),
    ascension: bad(),
    refinement: bad(),
    constellation: bad(),
    talent: int(2) ? bad() : { auto: bad(), skill: bad(), burst: bad() },
  });
  const stats = Array.from({ length: 20 }, () => ({
    key: key(),
    value: bad(),
    initialValue: bad(),
  }));
  const artifact = {
    ...row(),
    setKey: "Set",
    slotKey: "flower",
    mainStatKey: "hp",
    rarity: bad(),
    totalRolls: bad(),
    substats: stats,
    unactivatedSubstats: stats,
  };
  for (const value of [
    bad() ?? null,
    { format: "GOOD", characters: bad(), weapons: bad(), artifacts: bad() },
    {
      format: "GOOD",
      characters: [bad(), { key: "Amber" }, row(), row()],
      weapons: [bad(), row(), row()],
      artifacts: [
        bad(),
        artifact,
        { ...artifact, slotKey: bad(), setKey: key(), mainStatKey: key() },
      ],
    },
  ]) {
    const result = parseGoodText(JSON.stringify(value));
    if (!result.ok) continue;
    for (const c of result.characters.values()) {
      range(c.key.length, 1, inv.MAX_GOOD_KEY_LENGTH);
      range(c.level, 1, MAX_LEVEL);
      range(c.ascension, 0, MAX_ASCENSION);
      range(c.constellation, 0, MAX_CONSTELLATION);
      for (const t of Object.values(c.talents)) range(t, 1, MAX_TALENT);
    }
    for (const w of result.weapons) {
      range(w.key.length, 1, MAX_WEAPON_KEY_LENGTH);
      range(w.location.length, 0, inv.MAX_GOOD_KEY_LENGTH);
      range(w.level, 1, MAX_LEVEL);
      range(w.ascension, 0, MAX_ASCENSION);
      range(w.refinement, 1, MAX_REFINEMENT);
    }
    for (const a of result.artifacts) {
      range(a.setKey.length, 1, inv.MAX_GOOD_KEY_LENGTH);
      range(a.location.length, 0, inv.MAX_GOOD_KEY_LENGTH);
      range(a.mainStatKey.length, 1, inv.MAX_STAT_KEY_LENGTH);
      assert.ok(inv.INVENTORY_ARTIFACT_SLOTS.includes(a.slotKey));
      range(a.level, 0, inv.MAX_ARTIFACT_LEVEL);
      range(a.rarity, 1, 5);
      range(a.totalRolls ?? 0, 0, inv.MAX_ARTIFACT_TOTAL_ROLLS);
      range(a.substats.length, 0, inv.MAX_ARTIFACT_SUBSTATS);
      range(
        a.unactivatedSubstats?.length ?? 0,
        0,
        inv.MAX_UNACTIVATED_SUBSTATS,
      );
      for (const s of [...a.substats, ...(a.unactivatedSubstats ?? [])]) {
        range(s.key.length, 1, inv.MAX_STAT_KEY_LENGTH);
        assert.ok(
          Number.isFinite(s.value) && Number.isFinite(s.initialValue ?? 0),
        );
      }
    }
  }
});
if (process.env.FUZZ_COUNT)
  it("reports inventory coverage", () => console.log(coverage));

it("round trips every saved Traveler element", () => {
  const traveler = {
    name_id: "PlayerBoy",
    name: "Traveler",
    isOwned: true,
    progress: {
      element: "Geo",
      level: 80,
      ascension: 5,
      constellation: 4,
      talents: { normal: 2, skill: 7, burst: 8 },
      weapon: null,
      otherElements: {
        Dendro: {
          constellation: 6,
          talents: { normal: 3, skill: 8, burst: 9 },
        },
      },
    },
  } as CharacterOwned;
  const exported = serializeGoodDocument({ roster: [traveler] });
  const parsed = parseGoodText(JSON.stringify(exported));
  assert.ok(parsed.ok);
  const restored = applyGoodRoster(
    [{ ...traveler, isOwned: false, progress: null }],
    parsed.characters,
  )[0];
  assert.deepEqual(
    knownTravelerElements(restored?.progress),
    knownTravelerElements(traveler.progress),
  );
});
