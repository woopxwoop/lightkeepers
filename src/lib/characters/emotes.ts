/**
 * Character emotes a user can pick in place of a character's usual art.
 * Pure helpers over the CDN catalog (layout: `#lib/types/emote.js`).
 *
 * A choice is stored as `{ [uiAssetNameId]: emoteId }`. Image URLs come from the
 * ID alone, so icons never need the catalog — only the picker loads it.
 */
import type { CharacterEmote, EmoteIndex } from "#lib/types/emote.js";
import { uiAssetNameId } from "#lib/utils.js";

/** Chosen emote ID per character art stem (Travelers share one per twin). */
export type EmoteChoices = Record<string, string>;

const EMOTE_ID_RE = /^[ew]\d+$/;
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
        typeof entry[1] === "string" && EMOTE_ID_RE.test(entry[1]),
    ),
  );
}

export function chosenEmoteId(
  choices: EmoteChoices,
  nameId: string | null | undefined,
): string | null {
  return (nameId && choices[uiAssetNameId(nameId)]) || null;
}

/** Set a character's emote; `null` goes back to the usual art. */
export function withEmoteChoice(
  choices: EmoteChoices,
  nameId: string,
  id: string | null,
): EmoteChoices {
  const { [uiAssetNameId(nameId)]: _previous, ...rest } = choices;
  return id === null ? rest : { ...rest, [uiAssetNameId(nameId)]: id };
}

export function emotesFor(index: EmoteIndex, nameId: string): CharacterEmote[] {
  return index[uiAssetNameId(nameId)] ?? [];
}

/** The emote a saved ID points at, following IDs the catalog has since renamed. */
export function findEmote(
  emotes: readonly CharacterEmote[],
  id: string | null,
): CharacterEmote | undefined {
  if (id === null) return undefined;
  return emotes.find((e) => e.id === id || e.aliases?.includes(id));
}
