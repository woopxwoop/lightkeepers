import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  applyThemeColors,
  DEFAULT_DARK_COLORS,
  THEME_COLOR_KEYS,
} from "./preferences.ts";

const css = readFileSync(new URL("../ui/tokens.css", import.meta.url), "utf8");

/** A stand-in for the document root that records its inline properties. */
function fakeRoot() {
  const set = new Map<string, string>();
  return {
    set,
    style: {
      setProperty: (name: string, value: string | null) =>
        void set.set(name, value ?? ""),
      removeProperty: (name: string) => {
        const old = set.get(name) ?? "";
        set.delete(name);
        return old;
      },
    },
  };
}

describe("theme colors", () => {
  it("the color editor's defaults are the ones in tokens.css", () => {
    for (const key of THEME_COLOR_KEYS) {
      const value = css.match(new RegExp(`^ {2}--${key}: (.+);$`, "m"))?.[1];
      assert.equal(value, DEFAULT_DARK_COLORS[key], key);
    }
  });

  it("sets only the colors a player changed", () => {
    const root = fakeRoot();
    applyThemeColors(root, { "accent-1": "#5fd38a" });
    assert.deepEqual([...root.set], [["--accent-1", "#5fd38a"]]);
  });

  it("a player's text color also replaces the large-text color", () => {
    const root = fakeRoot();
    applyThemeColors(root, {
      "foreground-color": "#ffffff",
      "foreground-mid": "#cccccc",
    });
    assert.equal(root.set.get("--display-color"), "#ffffff");
    assert.equal(root.set.get("--display-mid"), "#cccccc");
    applyThemeColors(root, null);
    assert.equal(root.set.size, 0);
  });

  it("goes back to the defaults after a reset", () => {
    const root = fakeRoot();
    applyThemeColors(root, { "accent-1": "#5fd38a", "background-mid": "#123" });
    applyThemeColors(root, { "background-mid": "#123" });
    assert.deepEqual([...root.set], [["--background-mid", "#123"]]);
    applyThemeColors(root, null);
    assert.equal(root.set.size, 0);
  });
});
