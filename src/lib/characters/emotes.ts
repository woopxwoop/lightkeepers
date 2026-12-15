/**
 * Character emotes a user can pick in place of a character's headshot.
 * Pure helpers over the CDN catalog (layout: `#lib/types/emote.js`).
 *
 * A choice is stored as `{ [uiAssetNameId]: emoteId }`, or `HEADSHOT` to keep
 * the headshot while the emote pack (`emote-pack.ts`) is on. Image URLs come from the
 * ID alone, so icons never need the catalog — only the picker loads it.
 */
import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
import type { CharacterEmote, EmoteIndex } from "#lib/types/emote.js";
import { getCharacterPortrait, uiAssetNameId } from "#lib/utils.js";

/** Chosen emote ID per character art stem (Travelers share one per twin). */
export type EmoteChoices = Record<string, string>;

/** A saved choice of the plain headshot; never collides with an emote ID. */
export const HEADSHOT = "headshot";

const EMOTE_ID_RE = /^[ew]\d+$/;
const TRAVELER_TWIN: Record<string, string | undefined> = {
  PlayerBoy: "PlayerGirl",
  PlayerGirl: "PlayerBoy",
};
const EMOTE_BASE = "https://api.lightkeepers.moe/genshin/emotes";

export function emoteImageUrl(id: string, size: 128 | 256 = 256): string {
  return size === 256
    ? `${EMOTE_BASE}/${id}.webp`
    : `${EMOTE_BASE}/w${size}/${id}.webp`;
}

/** Saved choices from storage; malformed entries are dropped. */
export function parseEmoteChoices(raw: unknown): EmoteChoices {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" &&
        (entry[1] === HEADSHOT || EMOTE_ID_RE.test(entry[1])),
    ),
  );
}

/** The choices in effect: the visitor's own win over the pack's. */
export function withEmotePack(
  own: EmoteChoices,
  packOn: boolean,
  pack: Readonly<EmoteChoices> = EMOTE_PACK,
): EmoteChoices {
  return packOn ? { ...pack, ...own } : own;
}

export function chosenEmoteId(
  choices: EmoteChoices,
  nameId: string | null | undefined,
): string | null {
  const id = nameId ? choices[uiAssetNameId(nameId)] : undefined;
  return id === undefined || id === HEADSHOT ? null : id;
}

/** Small character image: the chosen emote, else the headshot. */
export function characterHeadshotUrl(
  choices: EmoteChoices,
  nameId: string,
): string {
  const id = chosenEmoteId(choices, nameId);
  return id ? emoteImageUrl(id, 128) : getCharacterPortrait(nameId);
}

/** Set a character's emote, or `HEADSHOT`. The newest choice goes last. */
export function withEmoteChoice(
  choices: EmoteChoices,
  nameId: string,
  id: string,
): EmoteChoices {
  const { [uiAssetNameId(nameId)]: _previous, ...rest } = choices;
  return { ...rest, [uiAssetNameId(nameId)]: id };
}

/**
 * The emotes to offer for a character. The site has one Traveler (`PlayerBoy`),
 * so either twin is offered both twins' emotes, their own first.
 */
export function emotesFor(index: EmoteIndex, nameId: string): CharacterEmote[] {
  const art = uiAssetNameId(nameId);
  const twin = TRAVELER_TWIN[art];
  return [...(index[art] ?? []), ...((twin && index[twin]) || [])];
}

/** The emote a saved ID points at, following IDs the catalog has since renamed. */
export function findEmote(
  emotes: readonly CharacterEmote[],
  id: string | null,
): CharacterEmote | undefined {
  if (id === null) return undefined;
  return emotes.find((e) => e.id === id || e.aliases?.includes(id));
}
