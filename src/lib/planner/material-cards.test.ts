import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import type {
  UpgradeCostsCatalog,
  UpgradeMaterialMeta,
  UpgradeMaterialSource,
  UpgradeMaterialWeekday,
} from "../types/upgrade-costs.ts";
import {
  aggregateGoalCosts,
  costsForGoal,
  createWeaponGoal,
} from "./calculator-goals.ts";
import {
  allDone,
  cardGoals,
  materialDays,
  materialTabs,
  openDaysText,
  type MaterialCard,
} from "./material-cards.ts";
import { materialsLeft, MORA_ID } from "./owned-materials.ts";
import { formatShortCount } from "./planner-cost-view.ts";

const material = (
  id: number,
  name: string,
  source?: UpgradeMaterialSource,
): UpgradeMaterialMeta => ({
  id,
  name,
  icon: `UI_${id}`,
  rankLevel: 4,
  ...(source ? { sources: [source] } : {}),
});

/** Weapon `n` costs `bags[n]` to ascend once. */
function catalogOf(
  materials: UpgradeMaterialMeta[],
  bags: Record<number, number>[],
  mora = 0,
): UpgradeCostsCatalog {
  return {
    characters: [],
    weapons: bags.map((bag, id) => ({
      id: id + 1,
      name: `W${id + 1}`,
      rankLevel: 4,
      weaponPromoteId: 1,
      icon: "",
      promotes: [
        { promoteLevel: 0, mora: 0, unlockMaxLevel: 20, items: [] },
        {
          promoteLevel: 1,
          mora,
          unlockMaxLevel: 40,
          items: Object.entries(bag).map(([item, count]) => ({
            id: Number(item),
            count,
          })),
        },
      ],
    })),
    materials: Object.fromEntries(materials.map((m) => [m.id, m])),
    curves: {
      avatarLevelExp: [],
      weaponLevelExpByRarity: { 4: Array(91).fill(100) },
      avatarExpItems: [],
      weaponExpItems: [{ id: 104013, count: 0, exp: 1000 }],
    },
  };
}
const goal = (weapon: number, id = `g${weapon}`, level = 20) =>
  createWeaponGoal(weapon, {
    id,
    start: { level: 20, ascension: 0 },
    target: { level, ascension: 1 },
  });

it("lays out each kind with its place, art, totals and who needs it", () => {
  const days: UpgradeMaterialWeekday[] = ["Mon", "Thu", "Sun"];
  const rift = { kind: "domain", name: "Forsaken Rift", days } as const;
  const catalog = catalogOf(
    [
      material(1, "Guide to Freedom", rift),
      material(2, "Philosophies of Freedom", rift),
      material(3, "Boreal Wolf's Nostalgia", {
        ...rift,
        name: "Cecilia Garden",
      }),
      material(4, "Slime", { kind: "common", name: "Slime", icon: "UI_Slime" }),
      material(5, "Cecilia"),
      material(202, "Mora"),
    ],
    [
      { 1: 2, 4: 6 },
      { 1: 3, 2: 1, 3: 4, 5: 7 },
    ],
    500,
  );
  const goals = [goal(1), goal(2, "g2", 40)];
  const costs = aggregateGoalCosts(goals, catalog);
  const tabs = materialTabs(costs, catalog);
  assert.deepEqual(
    tabs.map(({ label, count }) => [label, count]),
    [
      ["Domains", 3],
      ["Enemies", 1],
      ["Specialties and gems", 1],
      ["Mora and EXP", null],
    ],
  );
  const cards = tabs.flatMap((tab) => tab.cards);
  assert.deepEqual(
    cards.map((card) => [
      card.title,
      card.series,
      card.art,
      ...card.materials.map((m) => m.needed),
    ]),
    [
      ["Cecilia Garden", "", null, 4],
      ["Forsaken Rift", "Freedom", null, 5, 1],
      ["Slime", "", "UI_Slime", 6],
      ["Cecilia", "", null, 7],
      ["Mora", "", null, costs.mora],
      ["Weapon EXP", "", null, 2],
    ],
  );
  assert.deepEqual(
    cards.map((card) => card.openDays),
    ["Open Mon, Thu and Sun", "Open Mon, Thu and Sun", "", "", "", ""],
  );
  const who = (title: string) =>
    cardGoals(
      cards.find((card) => card.title === title)!,
      goals,
      catalog,
    ).map((g) => g.id);
  // g2 needs two of its materials.
  assert.deepEqual(who("Forsaken Rift"), ["g1", "g2"]);
  assert.deepEqual(who("Cecilia"), ["g2"]);
  assert.deepEqual(who("Mora"), ["g1", "g2"]);
  assert.deepEqual(who("Weapon EXP"), ["g2"]);
});

// Rule: the text names every day a domain is open and no other, from Monday on.
it("names exactly the days a domain is open", () => {
  const week = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
  // Every possible set of days, given in reverse order.
  for (let set = 1; set < 127; set++) {
    const open = week.filter((_, i) => set & (1 << i));
    const text = openDaysText(open.toReversed());
    assert.deepEqual(text.match(/Mon|Tue|Wed|Thu|Fri|Sat|Sun/g), open, text);
  }
  assert.equal(openDaysText(["Sun"]), "Open Sun");
  assert.equal(openDaysText(["Sun", "Sat"]), "Open Sat and Sun");
  assert.equal(openDaysText([...week]), "Open every day");
  assert.equal(openDaysText(undefined), "Open every day");
});

it("has no tabs when nothing is needed", () => {
  const catalog = catalogOf([], []);
  assert.deepEqual(materialTabs(aggregateGoalCosts([], catalog), catalog), []);
});

// Rule: a card's goals are exactly those that need any of its materials, each
// once and in the goals' order.
it("shows every material once with its full total, and each card's goals once", () => {
  const kinds = ["domain", "weekly", "boss", "elite", "common"] as const;
  for (let seed = 1; seed <= 500; seed++) {
    const { int } = prng(seed);
    const materials = Array.from({ length: 1 + int(12) }, (_, i) =>
      material(
        i + 1,
        `M${i + 1}`,
        int(4)
          ? {
              kind: kinds[int(5)]!,
              name: `Place ${int(4)}`,
              ...(int(2) ? { days: [int(2) ? "Mon" : "Tue"] } : {}),
            }
          : undefined,
      ),
    );
    const bags = Array.from({ length: 1 + int(5) }, () =>
      Object.fromEntries(materials.map((m) => [m.id, int(3)])),
    );
    const catalog = catalogOf(materials, bags);
    const goals = bags.map((_, i) => goal(i + 1));
    const costs = aggregateGoalCosts(goals, catalog);
    const shown = materialTabs(costs, catalog).flatMap((tab) => {
      const count = tab.cards.flatMap((card) => card.materials).length;
      if (tab.id !== "exp") assert.equal(tab.count, count, `seed ${seed}`);
      return tab.cards;
    });
    const keys = shown.map((card) => card.key);
    assert.equal(new Set(keys).size, keys.length, `seed ${seed}`);

    const rows = shown
      .flatMap((card) => card.materials)
      .map((m) => [m.id, m.needed]);
    // The slow way: ask each goal about each material.
    const expected = materials
      .map((m) => {
        const wants = goals.map(
          (g) => costsForGoal(g, catalog).materials[m.id] ?? 0,
        );
        return [String(m.id), wants.reduce((a, b) => a + b, 0)] as const;
      })
      .filter(([, total]) => total > 0);
    const byId = (a: readonly unknown[], b: readonly unknown[]) =>
      Number(a[0]) - Number(b[0]);
    assert.deepEqual(rows.sort(byId), expected.sort(byId), `seed ${seed}`);

    // Straight from the made-up costs: weapon n is goal n, and costs bags[n].
    for (const card of shown) {
      const who: string[] = [];
      for (const [n, bag] of bags.entries())
        if (card.materials.some((m) => bag[Number(m.id)]! > 0))
          who.push(goals[n]!.id);
      assert.deepEqual(
        cardGoals(card, goals, catalog).map((g) => g.id),
        who,
        `seed ${seed} ${card.key}`,
      );
    }
  }
});

/**
 * Rule: with saved amounts, everything the goals need shows exactly once: on a
 * card with what is missing, or under Done when the player has enough. What
 * isn't known stays on a card, never as 0 owned and never under Done.
 */
it("splits what is needed into missing and done", () => {
  const seen = { missing: 0, done: 0, unknown: 0, all: 0, crafted: 0 };
  for (let seed = 1; seed <= 2000; seed++) {
    const { int } = prng(seed);
    const materials = Array.from({ length: 1 + int(7) }, (_, i) => ({
      ...material(
        i + 1,
        `M${i + 1}`,
        int(3) ? { kind: "common", name: `Place ${int(3)}` } : undefined,
      ),
      // Ranks of three: 1 → 2 → 3, 4 → 5 → 6.
      ...(i % 3 < 2 ? { craftIntoId: i + 2, rankLevel: 1 + (i % 3) } : {}),
    }));
    const bag = Object.fromEntries(materials.map((m) => [m.id, int(4)]));
    const catalog = catalogOf(
      [...materials, material(202, "Mora"), material(104013, "Mystic")],
      [bag],
      int(3) * 700,
    );
    catalog.curves.weaponExpItems.unshift({ id: 104011, count: 0, exp: 300 });
    const goals = [goal(1, "g1", int(3) ? 21 + int(60) : 20)];
    const costs = aggregateGoalCosts(goals, catalog);
    const plenty = int(4) === 0;
    const owned = Object.fromEntries(
      [...materials.map((m) => m.id), 202, 104011, 104013]
        .filter(() => plenty || int(6) > 0)
        .map((id) => [id, plenty ? 1e6 : id === 202 ? int(1500) : int(7)]),
    );
    const craft = int(2) === 0;
    const left = materialsLeft(costs, owned, catalog, craft);
    const tabs = materialTabs(costs, catalog, left);
    const why = `seed ${seed}`;

    const cards = tabs.flatMap((tab) => tab.cards.flatMap((c) => c.materials));
    const done = tabs.flatMap((tab) => tab.done);
    const total = materialTabs(costs, catalog).flatMap((tab) =>
      tab.id === "exp" ? [] : tab.cards.flatMap((c) => c.materials),
    );
    const ids = [...cards, ...done].map((m) => m.id);
    assert.equal(new Set(ids).size, ids.length, why);
    const need = [
      ...total.map((m) => m.id),
      ...(costs.mora > 0 ? [MORA_ID] : []),
      ...(costs.weaponExp > 0 ? ["104013"] : []),
    ];
    assert.deepEqual([...ids].sort(), need.sort(), why);
    for (const m of cards) {
      assert.ok(m.left > 0, why);
      if (m.owned === null) {
        seen.unknown++;
        assert.equal(m.left, m.needed, why);
      } else if (m.id === "104013") {
        // Its bar shows the EXP itself, not whole ores.
        const { needed, left: short } = left.weaponExp;
        const part = (needed - short) / needed;
        assert.ok(Math.abs(m.owned! / m.needed - part) < 1e-9, why);
      } else assert.equal(m.owned! + m.left, m.needed, why);
      seen.missing++;
    }
    for (const m of done) {
      seen.done++;
      assert.ok(m.owned != null && m.owned >= m.needed, why);
    }
    for (const m of [...cards, ...done]) {
      if (m.id === "104013") {
        const { left: short } = left.weaponExp;
        // The fewest whole ores that finish it.
        assert.ok(m.left * 1000 >= short, why);
        assert.ok(short === 0 ? m.left === 0 : (m.left - 1) * 1000 < short);
        const known = "104011" in owned && "104013" in owned;
        assert.equal(m.owned !== null, known, why);
        continue;
      }
      const saved = owned[Number(m.id)];
      assert.equal(m.owned === null, saved === undefined, why);
      if (m.owned != null && m.owned !== saved) {
        seen.crafted++;
        assert.ok(craft, why);
      }
    }
    for (const tab of tabs)
      if (tab.id !== "exp")
        assert.equal(
          tab.count,
          tab.cards.flatMap((card) => card.materials).length,
          why,
        );
    const all = allDone(tabs);
    assert.equal(all !== null, cards.length === 0 && done.length > 0, why);
    if (all) {
      seen.all++;
      assert.deepEqual(all.map((m) => m.id).sort(), ids.sort(), why);
    }
  }
  for (const [what, times] of Object.entries(seen))
    assert.ok(times > 100, `${what} was reached only ${times} times`);
});

it("counts EXP in its best item once amounts are saved, and shortens only Mora", () => {
  const catalog = catalogOf(
    [material(202, "Mora"), material(104013, "Mystic Ore")],
    [{}],
    500,
  );
  const goals = [goal(1, "g1", 40)];
  const costs = aggregateGoalCosts(goals, catalog);
  const exp = (owned: Record<string, number>) => {
    const left = materialsLeft(costs, owned, catalog, false);
    const card = materialTabs(costs, catalog, left)[0]!.cards.at(-1)!;
    assert.deepEqual(cardGoals(card, goals, catalog), goals);
    return card.materials[0]!;
  };
  const known = exp({ 104013: 1 });
  assert.equal(known.name, "Mystic Ore");
  assert.deepEqual([known.owned, known.needed], [1, 2]);
  assert.equal(exp({ 202: 9 }).owned, null);
  assert.deepEqual([940, 2971, 99_999, 16_740_000].map(formatShortCount), [
    "940",
    "2,971",
    "99,999",
    "16.7M",
  ]);
});

it("puts each domain once, under the first day from today it opens", () => {
  const week: UpgradeMaterialWeekday[] = [
    "Sun",
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
  ];
  for (let seed = 1; seed <= 500; seed++) {
    const { int } = prng(seed);
    const cards: MaterialCard[] = Array.from({ length: int(9) }, (_, i) => {
      const days = week.filter(() => int(3) === 0);
      return {
        key: String(i),
        title: "",
        series: "",
        openDays: "",
        art: null,
        ...(days.length ? { days } : {}),
        materials: [],
      };
    });
    const now = int(7);
    const got = materialDays(cards, week[now]!);
    const placed = got.flatMap(({ day, cards }) =>
      cards.map((card) => [card.key, day]),
    );
    const expected = cards.map(({ key, days }) => {
      let wait = 0;
      while (days && !days.includes(week[(now + wait) % 7]!)) wait++;
      return [key, week[(now + wait) % 7]];
    });
    assert.deepEqual(placed.sort(), expected.sort(), `seed ${seed}`);
    const order = got.map(({ day }) => (week.indexOf(day) - now + 7) % 7);
    assert.deepEqual(order, [...order].sort(), `seed ${seed}`);
    assert.ok(got.every((d) => d.today === (d.day === week[now])));
  }
});
