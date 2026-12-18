import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { characterHref } from "./character-href.ts";

describe("characterHref", () => {
  it("opens the character in the Characters drawer", () => {
    assert.equal(characterHref("Flins"), "/characters?c=Flins");
  });

  it("puts a kit reference after the query", () => {
    assert.equal(
      characterHref("Xingqiu", "T256"),
      "/characters?c=Xingqiu#kit-T256",
    );
  });
});
