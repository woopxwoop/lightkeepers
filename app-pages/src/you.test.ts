/**
 * Svelte throws when two items of a list have the same key, and the character
 * panel is lost. An ATK% weapon has "ATK" twice: base ATK and its second stat.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse, type AST } from "svelte/compiler";
import weapons from "../../src/lib/data/weapon-index.json" with { type: "json" };

const source = readFileSync(new URL("./You.svelte", import.meta.url), "utf8");

/** The key `You.svelte` gives each item of `list`. */
function keyOf(list: string): (item: unknown, index: number) => unknown {
  const text = (node: unknown) => {
    const { start, end } = node as { start: number; end: number };
    return source.slice(start, end);
  };
  const found: AST.EachBlock[] = [];
  JSON.stringify(parse(source, { modern: true }).fragment, (_, node) => {
    if (node?.type === "EachBlock" && text(node.expression) === list)
      found.push(node);
    return node;
  });
  assert.equal(found.length, 1, `one list of ${list}`);
  const { context, index, key } = found[0]!;
  return new Function(
    text(context),
    index ?? "_",
    `return ${text(key)}`,
  ) as ReturnType<typeof keyOf>;
}

test("a weapon's stats have different keys", () => {
  const key = keyOf("weapon.stats");
  const labels = new Set(
    weapons.flatMap(({ subStat }) => subStat?.label ?? []),
  );
  assert.ok(labels.has("ATK"));
  for (const label of labels) {
    const stats = [
      { name: "ATK", icon: null, text: "608" },
      { name: label, icon: null, text: "49.6%" },
    ];
    assert.equal(new Set(stats.map(key)).size, stats.length, label);
  }
});
