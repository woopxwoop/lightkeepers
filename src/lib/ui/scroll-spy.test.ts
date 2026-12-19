import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pickActiveSection, readingLine } from "#lib/ui/scroll-spy.js";

const ids = ["na", "e", "q", "c6"];

describe("pickActiveSection", () => {
  it("is the first section before anything reaches the line", () => {
    assert.equal(
      pickActiveSection(ids, [300, 600, 900, 1200], 160, false),
      "na",
    );
  });

  it("is the last section whose top passed the line, even with several on screen", () => {
    assert.equal(
      pickActiveSection(ids, [-400, 120, 400, 700], 160, false),
      "e",
    );
  });

  it("is the last section at the bottom, though it never reached the line", () => {
    assert.equal(
      pickActiveSection(ids, [-900, -500, -100, 500], 160, true),
      "c6",
    );
  });

  it("skips sections missing from the DOM", () => {
    assert.equal(
      pickActiveSection(ids, [-400, undefined, 100, 700], 160, false),
      "q",
    );
  });

  it("is null with no sections", () => {
    assert.equal(pickActiveSection([], [], 160, false), null);
  });
});

describe("readingLine", () => {
  it("sits near the top, at most a quarter down", () => {
    assert.equal(readingLine(1000, 0), 160);
    assert.equal(readingLine(400, 0), 100);
  });

  it("stays below where a jump lands", () => {
    // A full character page: its sticky parts push jumps down to 184px.
    const line = readingLine(1000, 184);
    assert.equal(
      pickActiveSection(ids, [-400, 40, 190, 700], line, false),
      "q",
    );
  });
});
