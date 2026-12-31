import assert from "node:assert/strict";
import { test } from "node:test";
import { prng } from "../../src/lib/testing/prng.ts";
import type { Character } from "./characters.ts";
import { behind, kitOf, selection, type Audit, type Checked, type Filter, type Level, type Portrait } from "./audit.ts";

const portrait = (id: string): Portrait => ({ id, name: id, element: null, icon: "", splash: null });
const level = (reached: boolean): Level => ({ current: 80, target: 80, cap: 80, targetCap: 90, reached, icon: null });
const row = (id: string, met: (boolean | null)[] = []): Checked => ({
  ...portrait(id),
  usage: null,
  planner: "none",
  level: met[0] == null ? null : level(met[0]),
  weapon: met[1] == null ? null : level(met[1]),
  talents: met
    .slice(2)
    .flatMap((reached) =>
      reached === null
        ? []
        : [{ kind: "skill", label: "", name: "", current: 1, target: 2, currentPct: 10, targetPct: 20, reached }],
    ),
});

test("counts each unmet tile once, and none that is missing", () => {
  const { int } = prng(1);
  for (let run = 0; run < 500; run++) {
    const met = Array.from({ length: 5 }, () => [true, false, null][int(3)]!);
    let expected = 0;
    for (const tile of met) if (tile === false) expected++;
    assert.equal(behind(row("A", met)), expected, JSON.stringify(met));
  }
});

test("shows the held character, then the picked one, then the first in the list", () => {
  const { int } = prng(2);
  const ids = ["A", "B", "C", "D", "E", "F"];
  const lists: Filter[] = ["buildNext", "onTrack", "ignored"];
  for (let run = 0; run < 2000; run++) {
    const data: Audit = {
      hasRoster: true,
      buildNext: [],
      onTrack: [],
      ignored: [],
      emptyMessage: "",
      skipped: 0,
      ungraded: null,
    };
    for (const id of ids) {
      const at = int(4);
      if (at === 0) data.buildNext.push(row(id));
      if (at === 1) data.onTrack.push(row(id));
      if (at === 2) data.ignored.push(portrait(id));
    }
    const filter = lists[int(3)]!;
    const picked = [...ids, undefined][int(7)];
    const held = [...ids, undefined, undefined][int(8)];
    const listed = data[filter].map(({ id }) => id);
    const everyone = lists.flatMap((key) => data[key].map(({ id }) => id));
    let expected: string | undefined = listed[0];
    if (picked && listed.includes(picked)) expected = picked;
    if (held && everyone.includes(held)) expected = held;
    assert.equal(selection(data, filter, picked, held)?.id, expected, JSON.stringify({ data, filter, picked, held }));
  }
});

test("takes the Traveler's icons from the selected element only", () => {
  const { int } = prng(3);
  const all = ["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"];
  for (let run = 0; run < 500; run++) {
    const id = ["PlayerBoy", "PlayerGirl"][int(2)]!;
    const saved = all.filter(() => int(2));
    const selected = [...saved, undefined][int(saved.length + 1)];
    const goals = all.filter(() => int(4)).map((element) => ({ item: `${id}-${element}`, element, suggested: null }));
    const elements = saved.map((element) => ({ element, selected: element === selected }));
    const characters = [{ id: "Furina" }, { id, goals, progress: { elements } }] as unknown as Character[];
    const expected = goals.some(({ element }) => element === selected) ? `${id}-${selected}` : undefined;
    assert.equal(kitOf(id, characters), expected, JSON.stringify({ selected, goals }));
    assert.equal(kitOf(id, undefined), undefined);
    assert.equal(kitOf("Furina", characters), "Furina");
  }
});
