import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { filter, type Achievement, type Achievements } from "./achievements.ts";
import { random } from "./random.ts";

const row = (id: number, category: number, name: string, description: string): Achievement => ({
  id,
  category,
  name,
  description,
  primogems: 5,
  tiers: { done: 0, total: 1 },
  progress: null,
  finishedAt: null,
});

test("a row shows exactly when its category and every word match, in the site's order", () => {
  const WORDS = ["open", "chest", "wind", "liyue", "boss"];
  let [shown, hidden] = [0, 0];
  for (let seed = 0; seed < 2000; seed++) {
    const pick = random(seed);
    const some = (most: number) => Array.from({ length: pick(most + 1) }, () => WORDS[pick(WORDS.length)]!);
    const texts = new Map<number, string[]>();
    const rows = Array.from({ length: pick(12) }, (_, id) => {
      const [name, description] = [some(2), some(4)];
      texts.set(id, [...name, ...description]);
      return row(id, pick(3), name.join(" ").toUpperCase(), `${description.join(", ")}.`);
    });
    const category = pick(2) ? pick(3) : null;
    const search = some(2);
    const found = filter(rows, category, ` ${search.join("  ")} `).map(({ id }) => id);
    const expected: number[] = [];
    for (const { id, category: own } of rows) {
      const fits = category === null || own === category;
      if (fits && search.every((word) => texts.get(id)!.includes(word))) expected.push(id);
    }
    assert.deepEqual(found, expected, `seed ${seed}`);
    shown += found.length;
    hidden += rows.length - found.length;
  }
  assert.ok(shown > 1000 && hidden > 1000);
});

test("punctuation and accents don't matter", () => {
  const rows = [row(1, 0, "\"...Smells Like Déjà Vu\"", "Reach 80,000 points.")];
  for (const search of ["deja vu", "Smells vu", "80000", "80,000"]) {
    assert.equal(filter(rows, null, search).length, 1, search);
  }
});

test("the site's example has what the page reads", () => {
  const file = new URL("../../docs/sync-achievements.example.json", import.meta.url);
  const { achievements } = JSON.parse(readFileSync(file, "utf8")) as { achievements: Achievements };
  const { categories, todo, finished } = achievements;
  for (const { id } of categories) {
    const both = [...filter(todo, id, ""), ...filter(finished, id, "")];
    assert.ok(both.length > 0 && both.every((row) => row.name && row.primogems && row.tiers.total));
  }
  assert.equal(todo[0]!.progress!.label, "45 / 50");
});
