import assert from "node:assert/strict";
import { it } from "node:test";
import { problemOf } from "./import-problem.ts";
import { rosterTransport } from "./roster-sync.ts";

it("names everything the server left out", () => {
  for (const [omitted, text] of [
    [[], ""],
    [["materials"], "Materials weren't saved"],
    [["weapons", "artifacts"], "Weapons and artifacts weren't saved"],
    [
      ["weapons", "artifacts", "materials"],
      "Weapons, artifacts and materials weren't saved",
    ],
  ] as const)
    assert.equal(problemOf(omitted), text);
});

it("reports what any accepted write left out, not only an import's first", async () => {
  const reported: unknown[] = [];
  let omitted: string[] | undefined = ["materials"];
  const transport = rosterTransport(
    {
      read: async () => ({ status: "error", message: "unexpected read" }),
      write: async () => ({ status: "written", rev: "2", omitted }),
    },
    () => {},
    (...args) => reported.push(args),
  );
  await transport.write([], "1", "player");
  omitted = undefined;
  await transport.write([], "2", "player");
  const gear = { weapons: [], artifacts: [] };
  await transport.write([], "2", "player", gear);
  assert.deepEqual(reported, [[["materials"], "player"]]);
  // Only newer materials settle it.
  await transport.write([], "2", "player", { ...gear, materials: { 202: 1 } });
  assert.deepEqual(reported.slice(1), [[[], "player"]]);
});
