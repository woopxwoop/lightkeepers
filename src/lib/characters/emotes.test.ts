import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMOTE_PACK } from "./emote-pack.ts";
import {
  characterHeadshotUrl,
  chosenEmoteId,
  emoteImageUrl,
  emotesFor,
  findEmote,
  HEADSHOT,
  parseEmoteChoices,
  withEmoteChoice,
  withEmotePack,
} from "./emotes.ts";

describe("emote choices", () => {
  it("drops malformed saved entries", () => {
    assert.deepEqual(
      parseEmoteChoices({
        Hutao: "e10005",
        Amber: "../x",
        Lisa: 3,
        Kaeya: "w9",
        Klee: HEADSHOT,
      }),
      { Hutao: "e10005", Kaeya: "w9", Klee: HEADSHOT },
    );
    for (const raw of [null, undefined, "e1", ["e1"]]) {
      assert.deepEqual(parseEmoteChoices(raw), {});
    }
  });

  it("sets one character without touching the others", () => {
    const one = withEmoteChoice({ Amber: "e1" }, "Hutao", "e10005");
    assert.deepEqual(one, { Amber: "e1", Hutao: "e10005" });
    assert.deepEqual(withEmoteChoice(one, "Amber", HEADSHOT), {
      Hutao: "e10005",
      Amber: HEADSHOT,
    });
  });

  it("shares a Traveler's choice across elements", () => {
    const choices = withEmoteChoice({}, "PlayerBoy-Anemo", "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerBoy"), "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerBoy-Pyro"), "e2001");
    assert.equal(chosenEmoteId(choices, "PlayerGirl"), null);
    assert.equal(chosenEmoteId(choices, undefined), null);
  });

  it("lets the visitor's own picks win over the pack", () => {
    const pack = { Hutao: "e1", Klee: "e2", Amber: "e3" };
    const own = { Klee: "e9", Amber: HEADSHOT };
    const on = withEmotePack(own, true, pack);
    assert.equal(chosenEmoteId(on, "Hutao"), "e1");
    assert.equal(chosenEmoteId(on, "Klee"), "e9");
    assert.equal(chosenEmoteId(on, "Amber"), null);
    assert.equal(withEmotePack(own, false, pack), own);
  });

  it("the pack holds well-formed emote IDs", () => {
    assert.deepEqual(parseEmoteChoices(EMOTE_PACK), EMOTE_PACK);
  });
});

describe("characterHeadshotUrl", () => {
  it("uses the picked emote, else the headshot", () => {
    const choices = { PlayerBoy: "e2001", Hutao: HEADSHOT };
    assert.match(
      characterHeadshotUrl(choices, "PlayerBoy-Geo"),
      /\/emotes\/w128\/e2001\.webp$/,
    );
    assert.match(
      characterHeadshotUrl(choices, "Hutao"),
      /\/UI_AvatarIcon_Hutao\.webp$/,
    );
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

  it("offers the Traveler both twins' emotes, their own first", () => {
    const twins = {
      ...index,
      PlayerGirl: [{ id: "e1014", name: "Please~", set: 1 }],
    };
    const ids = (nameId: string) => emotesFor(twins, nameId).map((e) => e.id);
    assert.deepEqual(ids("PlayerBoy-Geo"), ["e53001", "e1014"]);
    assert.deepEqual(ids("PlayerGirl"), ["e1014", "e53001"]);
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
