import assert from "node:assert/strict";
import { test } from "node:test";
import weapons from "../data/weapon-index.json" with { type: "json" };
import { softHyphens } from "./soft-hyphens.ts";

const shown = (name: string) => softHyphens(name).replaceAll("\u00AD", "|");

test("long words break between syllables, short ones never", () => {
  assert.equal(shown("Sangonomiya Kokomi"), "San|go|no|miya Kokomi");
  assert.equal(shown("Redhorn Stonethresher"), "Redhorn Sto|ne|thresher");
  assert.equal(shown("Kamisato Ayaka"), "Kamisato Ayaka");
});

test("only soft hyphens are added, three letters or more from each end", () => {
  for (const { name } of Object.values(weapons)) {
    assert.equal(softHyphens(name).replaceAll("\u00AD", ""), name);
    for (const word of shown(name).match(/[\p{L}|]+/gu) ?? []) {
      if (!word.includes("|")) continue;
      assert.ok(word.replaceAll("|", "").length >= 11, word);
      assert.match(word, /^\p{L}{3}.*\p{L}{3}$/u);
    }
  }
});
