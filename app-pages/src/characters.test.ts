import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ELEMENTS,
  leveled,
  list,
  opening,
  shortName,
  shownBuild,
  step,
  wears,
  type Build,
  type Character,
  type Element,
  type Progress,
  type Want,
  type Worn,
} from "./characters.ts";
import { random } from "./random.ts";

const NAMES = ["Hu Tao", "Yae Miko", "Amber", "Ambér", "Xiao", "Xiangling", "Aino", "Traveler"];

function example(seed: number) {
  const pick = random(seed);
  const characters = Array.from({ length: pick(20) }, (_, i): Character => {
    const owned = pick(3) > 0;
    return {
      id: "c" + i,
      name: NAMES[pick(NAMES.length)]!,
      element: ELEMENTS[pick(ELEMENTS.length + 1)] ?? null,
      weaponType: "Bow",
      rarity: 4 + pick(2),
      beta: false,
      icon: "",
      art: "",
      splash: "",
      owned,
      // An owned one without saved levels still comes before the others.
      progress:
        owned && pick(4)
          ? {
              level: 1 + pick(4) * 20,
              ascension: 0,
              constellation: pick(7),
              talents: null,
              weapon: null,
              sets: [],
              stats: [],
              artifacts: [],
            }
          : null,
      goals: [],
    };
  });
  const elements: Element[] = ELEMENTS.filter(() => pick(4) === 0);
  const search = ["", "", "a", "AMBER", "hu-tao", " yae m", "zzz"][pick(7)]!;
  const shuffled = [...characters];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  return { characters, shuffled, filter: { search, elements } };
}

/** Written separately from the code: what a search should find. */
const FINDS: Record<string, string[]> = {
  "": NAMES,
  a: NAMES,
  AMBER: ["Amber", "Ambér"],
  "hu-tao": ["Hu Tao"],
  " yae m": ["Yae Miko"],
  zzz: [],
};

test("shows exactly the matching characters, owned and strongest first, in any input order", () => {
  for (let seed = 0; seed < 3000; seed++) {
    const { characters, shuffled, filter } = example(seed);
    const before = JSON.stringify(characters);
    const shown = list(characters, filter);
    const finds = FINDS[filter.search]!.filter((name) => filter.search !== "a" || /a/i.test(name));
    const expected = characters.filter(
      (c) =>
        finds.includes(c.name) &&
        (filter.elements.length === 0 || filter.elements.some((e) => e === c.element)),
    );
    assert.deepEqual(shown.map((c) => c.id).sort(), expected.map((c) => c.id).sort(), `seed ${seed}`);

    for (const [i, next] of shown.slice(1).entries()) {
      const last = shown[i]!;
      const [a, b] = [last.progress?.level ?? 0, next.progress?.level ?? 0];
      assert.ok(last.owned || !next.owned, `seed ${seed}: an unowned character came first`);
      if (last.owned !== next.owned) continue;
      assert.ok(a >= b, `seed ${seed}: a lower level came first`);
      if (a === b) assert.ok(last.rarity >= next.rarity, `seed ${seed}: rarity`);
    }
    assert.deepEqual(list(shuffled, filter), shown, `seed ${seed}: order`);
    assert.equal(JSON.stringify(characters), before, `seed ${seed}: changed its input`);
  }
});

test("arrow keys stay in the grid, and undo each other when they move", () => {
  const back: Record<string, string> = {
    ArrowLeft: "ArrowRight",
    ArrowRight: "ArrowLeft",
    ArrowUp: "ArrowDown",
    ArrowDown: "ArrowUp",
  };
  for (let seed = 0; seed < 3000; seed++) {
    const pick = random(seed);
    const count = 1 + pick(130);
    const columns = 1 + pick(9);
    const at = pick(count);
    for (const [key, opposite] of Object.entries(back)) {
      const to = step(key, at, count, columns)!;
      assert.ok(to >= 0 && to < count, `seed ${seed}: ${key} left the grid`);
      if (to !== at) assert.equal(step(opposite, to, count, columns), at, `seed ${seed}: ${key}`);
    }
    assert.equal(step("Home", at, count, columns), 0);
    assert.equal(step("End", at, count, columns), count - 1);
    assert.equal(step("a", at, count, columns), null);
  }
});

test("only long names lose their first words", () => {
  for (const [name, short] of [
    ["Kaedehara Kazuha", "Kazuha"],
    ["Yae Miko", "Yae Miko"],
    ["Wriothesley", "Wriothesley"],
    ["Alexandrovna", "Alexandrovna"],
  ] as const) {
    assert.equal(shortName(name), short);
  }
});

test("a build is worn exactly when every part has its own set", () => {
  let [yes, no] = [0, 0];
  for (let seed = 0; seed < 5000; seed++) {
    const pick = random(seed);
    const names = ["A", "B", "C", "D"];
    const worn = names.flatMap((name): Worn[] =>
      pick(2) ? [{ name, icon: null, count: pick(2) ? 4 : 2 }] : [],
    );
    const wants = Array.from(
      { length: 1 + pick(2) },
      (_, __, count = pick(3) ? 2 : 4): Want => ({ sets: names.filter(() => pick(2)), count }),
    );
    // Written the long way: try every way to give the parts a set.
    const ways = wants.reduce<Worn[][]>(
      (ways, _) => ways.flatMap((way) => worn.map((set) => [...way, set])),
      [[]],
    );
    const expected = ways.some(
      (way) =>
        new Set(way).size === way.length &&
        way.every((set, i) => wants[i]!.sets.includes(set.name) && set.count >= wants[i]!.count),
    );
    assert.equal(wears(worn, wants), expected, `seed ${seed}`);
    if (expected) yes++;
    else no++;
  }
  assert.ok(yes > 500 && no > 500);
});

test("shows constellations and talents only under the element they belong to", () => {
  let missing = 0;
  for (let seed = 0; seed < 500; seed++) {
    const pick = random(seed);
    const known = new Map(
      ELEMENTS.filter(() => pick(2)).map((element) => [
        element,
        { constellation: pick(7), talents: { normal: 1 + pick(10), skill: 1 + pick(10), burst: 1 + pick(10) } },
      ]),
    );
    const elements = [...known].map(([element, own], i) => ({ element, selected: i === 0, ...own }));
    const shared = { level: 90, ascension: 6, weapon: null, sets: [], stats: [], artifacts: [] };
    const traveler: Progress = { ...shared, constellation: null, talents: null, elements };
    for (const element of ELEMENTS) {
      const shown = leveled(traveler, element);
      const own = known.get(element);
      if (!own) missing++;
      assert.deepEqual(shown && { constellation: shown.constellation, talents: shown.talents }, own ?? null, `seed ${seed}`);
    }
    // Everyone else has one element, whatever is chosen, also when C0.
    const own = { constellation: pick(2), talents: { normal: 1, skill: 1, burst: 1 } };
    assert.deepEqual(leveled({ ...shared, ...own, elements: [] }, "Geo"), own);
    // A site that doesn't send elements yet.
    assert.equal(leveled({ ...shared, constellation: null, talents: null }, "Geo"), null);
  }
  assert.ok(missing > 500);
});

test("opens on the chosen element, then the synced one, then a planned one", () => {
  const goals = ["Pyro", "Geo", "Cryo"].map((element) => ({ item: `PlayerBoy-${element}`, element }));
  const talents = { normal: 1, skill: 1, burst: 1 };
  const synced = {
    elements: [
      { element: "Pyro", selected: false, constellation: 0, talents },
      { element: "Geo", selected: true, constellation: 0, talents },
    ],
  };
  const planned = (item: string) => item === "PlayerBoy-Cryo";
  const none = () => false;
  assert.equal(opening({ goals, progress: synced }, "PlayerBoy-Pyro", planned)?.element, "Pyro");
  assert.equal(opening({ goals, progress: synced }, undefined, planned)?.element, "Geo");
  // Nothing synced, or a site that doesn't send elements yet.
  for (const progress of [null, {}, { elements: [] }]) {
    assert.equal(opening({ goals, progress }, undefined, planned)?.element, "Cryo");
    assert.equal(opening({ goals, progress }, undefined, none)?.element, "Pyro");
  }
  assert.equal(opening({ goals: [], progress: synced }, undefined, planned), undefined);
});

test("shows only the picked build, else the worn one, else the first, and the mix when there is no list", () => {
  const names = ["A", "B", "C"];
  const seen = { picked: 0, worn: 0, first: 0, old: 0 };
  for (let seed = 0; seed < 3000; seed++) {
    const pick = random(seed);
    // Any list can be empty: a build without sims has no numbers.
    const own = (from: string): Build => ({
      weapons: pick(2) ? [{ name: from + " weapon", icon: null }] : [],
      sets: [],
      mainStats: [],
      substats: pick(2) ? [{ name: from + " stat", icon: null }] : [],
      invest: pick(2) ? [{ title: from, fromGuide: false, rows: [] }] : [],
    });
    const builds = pick(5) ? own("mix") : null;
    const separate = names.filter(() => pick(2)).map((id) => ({ ...own(id), id, name: "Build " + id }));
    // An older site leaves the list out.
    const answer = pick(3) ? { builds, separateBuilds: separate } : { builds };
    const before = structuredClone(answer);
    const picked = [undefined, "gone", ...names][pick(5)];
    // An older site doesn't say what they wear.
    const worn = [undefined, "gone", ...names][pick(5)];
    const shown = shownBuild(answer, picked, worn);

    if (!answer.separateBuilds?.length) {
      assert.deepEqual(shown, { build: builds }, `seed ${seed}`);
      seen.old++;
    } else {
      const ids = separate.map(({ id }) => id);
      const wanted = [picked, worn].filter((id) => id && ids.includes(id));
      const id = wanted[0] ?? ids[0]!;
      assert.equal(shown.id, id, `seed ${seed}`);
      assert.deepEqual(shown.build, separate[ids.indexOf(id)], `seed ${seed}`);
      assert.doesNotMatch(JSON.stringify(shown), /mix/, `seed ${seed}: filled from the mix`);
      if (id === picked) seen.picked++;
      else if (id === worn) seen.worn++;
      else seen.first++;
    }
    assert.deepEqual(answer, before, `seed ${seed}: changed its input`);
  }
  assert.ok(Object.values(seen).every((count) => count > 200));
});
