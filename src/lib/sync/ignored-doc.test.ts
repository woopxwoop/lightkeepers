/**
 * Rule: for each character, the side that changed them since the last agreed
 * copy wins; without an agreed copy, everyone ignored on either side stays.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "#lib/testing/prng.js";
import { mergeIgnored, parseIgnored, withIgnored } from "./ignored-doc.ts";

const IDS = ["A", "B", "C", "D", "E"];

describe("ignored list", () => {
  it("reads only ids, sorted and once each", () => {
    assert.deepEqual(parseIgnored(["B", 1, "", null, "A", "B"]), ["A", "B"]);
    assert.deepEqual(parseIgnored({ A: true }), []);
  });

  it("adds and takes out one character", () => {
    assert.deepEqual(withIgnored(["B"], "A", true), ["A", "B"]);
    assert.deepEqual(withIgnored(["A", "B"], "A", true), ["A", "B"]);
    assert.deepEqual(withIgnored(["A", "B"], "A", false), ["B"]);
  });

  it("merges like deciding each character by hand", () => {
    const rng = prng(1);
    const pick = () => IDS.filter(() => rng.int(2) === 0);
    for (let run = 0; run < 5000; run++) {
      const base = rng.int(5) === 0 ? null : pick();
      const local = pick();
      const remote = pick();
      const expected = IDS.filter((id) => {
        const here = local.includes(id);
        const there = remote.includes(id);
        if (base === null) return here || there;
        return here !== base.includes(id) ? here : there;
      });
      assert.deepEqual(
        mergeIgnored(base, local, remote),
        expected,
        JSON.stringify({ base, local, remote }),
      );
    }
  });
});
