import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  chosenEmoteId,
  emoteImageUrl,
  emotesFor,
  findEmote,
  parseEmoteChoices,
  withEmoteChoice,
} from "./emotes.ts";

describe("emote choices", () => {
  it("drops malformed saved entries", () => {
    assert.deepEqual(
      parseEmoteChoices({
        Hutao: "e10005",
        Amber: "../x",
        Lisa: 3,
        Kaeya: "w9",
      }),
      { Hutao: "e10005", Kaeya: "w9" },
    );
    for (const raw of [null, undefined, "e1", ["e1"]]) {
      assert.deepEqual(parseEmoteChoices(raw), {});
    }
  });

  it("sets and clears one character without touching the others", () => {
    const one = withEmoteChoice({ Amber: "e1" }, "Hutao", "e10005");
    assert.deepEqual(one, { Amber: "e1", Hutao: "e10005" });
    assert.deepEqual(withEmoteChoice(one, "Hutao", null), { Amber: "e1" });
  });

  it("shares a Traveler's choice across elements", () => {
    const choices = withEmoteChoice({}, "PlayerBoy-Anemo", "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerBoy"), "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerBoy-Pyro"), "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerGirl"), null);
    assert.equal(chosenEmoteId(choices, undefined), null);
  });
});

describe("emote catalog", () => {
  const index = {
    PlayerBoy: [{ id: "e53001", name: "Hi", set: 53, aliases: ["w77"] }],
  };

  it("looks up by art stem; unknown characters have none", () => {
    assert.equal(emotesFor(index, "PlayerBoy-Geo").length, 1);
    assert.deepEqual(emotesFor(index, "Aloy"), []);
  });

  it("finds an emote by a previous ID", () => {
    assert.equal(findEmote(index.PlayerBoy, "w77")?.id, "e53001");
    assert.equal(findEmote(index.PlayerBoy, "e1"), undefined);
    assert.equal(findEmote(index.PlayerBoy, null), undefined);
  });

  it("builds URLs for both sizes", () => {
    assert.match(emoteImageUrl("e1"), /\/genshin\/emotes\/e1\.webp$/);
    assert.match(
      emoteImageUrl("e1", 128),
      /\/genshin\/emotes\/w128\/e1\.webp$/,
    );
  });
});
