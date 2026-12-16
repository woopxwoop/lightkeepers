import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { characterListAction } from "./character-list-keys.ts";

const press = (key: string, extra = {}) => ({
  key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...extra,
});
const open = {
  editing: false,
  open: true,
  keysTaken: false,
  columns: () => 5,
};

describe("characterListAction", () => {
  it("steps through cards, and by a row for up and down", () => {
    const by = (key: string) => characterListAction(press(key), open);
    assert.deepEqual(by("ArrowRight"), { type: "step", by: 1 });
    assert.deepEqual(by("ArrowLeft"), { type: "step", by: -1 });
    assert.deepEqual(by("ArrowDown"), { type: "step", by: 5 });
    assert.deepEqual(by("ArrowUp"), { type: "step", by: -5 });
    assert.deepEqual(by("Escape"), { type: "close" });
    assert.equal(by("a"), null);
  });

  it("only starts from the right arrow when nothing is open", () => {
    const closed = { ...open, open: false };
    assert.deepEqual(characterListAction(press("ArrowRight"), closed), {
      type: "step",
      by: 1,
    });
    for (const key of ["ArrowLeft", "ArrowDown", "ArrowUp", "Escape"]) {
      assert.equal(characterListAction(press(key), closed), null, key);
    }
  });

  it("leaves browser shortcuts alone", () => {
    for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
      assert.equal(
        characterListAction(press("ArrowLeft", { [modifier]: true }), open),
        null,
        modifier,
      );
    }
  });

  it("leaves keys another control owns or already handled", () => {
    for (const key of ["ArrowRight", "ArrowDown", "Escape"]) {
      assert.equal(
        characterListAction(press(key), { ...open, keysTaken: true }),
        null,
      );
      assert.equal(
        characterListAction(press(key, { defaultPrevented: true }), open),
        null,
      );
    }
  });

  it("only takes Escape while editing", () => {
    const editing = { ...open, open: false, editing: true };
    assert.deepEqual(characterListAction(press("Escape"), editing), {
      type: "stop-editing",
    });
    assert.equal(characterListAction(press("ArrowRight"), editing), null);
  });
});
