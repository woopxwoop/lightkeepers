import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { requireIgnoredWrite } from "./audit-ignored.ts";

const REV = "2026-12-27T00:00:00.000Z";

describe("requireIgnoredWrite", () => {
  it("sorts the ids and drops repeats", () => {
    assert.deepEqual(
      requireIgnoredWrite({ ignored: ["B", "A", "B"], baseRev: REV }),
      { ignored: ["A", "B"], baseRev: REV },
    );
    assert.deepEqual(requireIgnoredWrite({ ignored: [], baseRev: null }), {
      ignored: [],
      baseRev: null,
    });
  });

  it("refuses anything else", () => {
    for (const body of [
      {},
      { ignored: "A", baseRev: null },
      { ignored: [1], baseRev: null },
      { ignored: [""], baseRev: null },
      { ignored: ["x".repeat(65)], baseRev: null },
      {
        ignored: Array.from({ length: 257 }, (_, i) => `c${i}`),
        baseRev: null,
      },
      { ignored: ["A"] },
      { ignored: ["A"], baseRev: "nope" },
    ]) {
      assert.throws(
        () => requireIgnoredWrite(body),
        (err: { status?: number }) => err.status === 400,
        JSON.stringify(body).slice(0, 80),
      );
    }
  });
});
