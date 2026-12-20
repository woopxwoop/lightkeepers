/**
 * Which files an agent's edit touches, from each tool's hook payload.
 *
 * Run: node --test agent-hooks/lib.test.mjs
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { editedPaths, isGeneratedTypes, root } from "./lib.mjs";

const patch = (...lines) => ({
  cwd: root,
  tool_name: "apply_patch",
  tool_input: {
    command: ["*** Begin Patch", ...lines, "*** End Patch"].join("\n"),
  },
});
const TYPES = "src/lib/types/database.types.ts";

describe("editedPaths", () => {
  it("reads Claude Code's file_path", () => {
    const tool_input = { file_path: join(root, TYPES) };
    assert.deepEqual(editedPaths({ cwd: root, tool_input }), [TYPES]);
  });

  it("reads every file in a Codex patch", () => {
    const payload = patch(
      "*** Update File: src/a.ts",
      "*** Move to: src/b.ts",
      "@@",
      "-x",
      "+*** Add File: not-a-header.ts",
      "*** Add File: src/c d.ts\r",
      "+x",
      `*** Delete File: ${join(root, TYPES)}`,
    );
    const paths = editedPaths(payload);
    assert.deepEqual(paths, ["src/a.ts", "src/b.ts", "src/c d.ts", TYPES]);
    assert.ok(paths.some(isGeneratedTypes));
  });

  it("resolves patch paths from the folder the agent works in", () => {
    const payload = patch("*** Update File: types/database.types.ts");
    payload.cwd = join(root, "src/lib");
    assert.deepEqual(editedPaths(payload), [TYPES]);
  });

  it("ignores files outside the repo and payloads without any", () => {
    assert.deepEqual(editedPaths(patch("*** Add File: ../other/a.ts")), []);
    assert.deepEqual(editedPaths({}), []);
  });
});
