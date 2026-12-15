/**
 * Run: pnpm exec tsx --test src/lib/ui/one-row.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { oneRowLayout, tilesPerRow } from "./one-row.ts";

describe("tilesPerRow", () => {
  it("counts tiles with gaps between them, not after the last", () => {
    assert.equal(tilesPerRow(344, 80, 8), 4); // 4×80 + 3×8 = 344
    assert.equal(tilesPerRow(343, 80, 8), 3);
  });
  it("never reports fewer than one", () => {
    assert.equal(tilesPerRow(0, 80, 8), 1);
    assert.equal(tilesPerRow(40, 80, 8), 1);
  });
});

describe("oneRowLayout", () => {
  it("shows everything without a button when it fits", () => {
    assert.deepEqual(oneRowLayout(4, 4, false), { shown: 4, hidden: 0, toggle: false });
  });
  it("collapsed, gives the last slot of the row to the button", () => {
    assert.deepEqual(oneRowLayout(6, 4, false), { shown: 3, hidden: 3, toggle: true });
  });
  it("expanded, shows everything and keeps the button to fold back", () => {
    assert.deepEqual(oneRowLayout(6, 4, true), { shown: 6, hidden: 0, toggle: true });
  });
  it("keeps at least one item beside the button", () => {
    assert.deepEqual(oneRowLayout(3, 1, false), { shown: 1, hidden: 2, toggle: true });
  });
});
