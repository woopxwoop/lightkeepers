import assert from "node:assert/strict";
import { test } from "node:test";
import { crafted } from "./crafting.ts";

test("only the counts of materials that craft change", () => {
  const row = (id: string, held: number, needed: number) => ({
    id,
    name: id,
    icon: null,
    held,
    needed,
  });
  const groups = [
    {
      kind: "domain",
      name: "D",
      days: null,
      rows: [row("material/1", 1, 4), row("mora", 5, 9)],
    },
  ];
  const chain = [
    { id: "material/0", held: 7, needed: 0 },
    { id: "material/1", held: 1, needed: 4 },
  ];
  const [group] = crafted(groups, [chain]);
  assert.deepEqual(group!.rows, [row("material/1", 3, 4), row("mora", 5, 9)]);
  assert.equal(groups[0]!.rows[0]!.held, 1);
});
