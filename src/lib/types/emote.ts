/**
 * Character emote catalog (CDN), built by the scripts pipeline
 * (`scripts/data/build-emote-catalog.ts` → `scripts/sync/emotes-r2.ts`).
 *
 *   genshin/data/emotes.json          EmoteIndex
 *   genshin/emotes/{id}.webp          256px
 *   genshin/emotes/w128/{id}.webp     128px
 *
 * Only Paimon's Paintings emotes that show a playable character are listed.
 */

/** One emote a user can pick to represent a character. */
export type CharacterEmote = {
  /**
   * Stable ID; store this as the user's choice.
   * `e{emojiId}` for emotes in the game's emoji tables (e.g. `e49016`),
   * `w{wikiPageId}` for sets not in the game yet.
   */
  id: string;
  /** Official English name (game TextMap), else the wiki caption. */
  name: string;
  /** Paimon's Paintings set number. */
  set: number;
  /**
   * Earlier IDs of this emote (e.g. its `w…` ID before the game added the
   * set). Map a saved alias to `id` when reading a stored choice.
   */
  aliases?: string[];
};

/**
 * Playable character `name_id` → emotes, oldest set first. Travelers are
 * keyed `PlayerBoy` / `PlayerGirl` (see `uiAssetNameId`).
 */
export type EmoteIndex = Record<string, CharacterEmote[]>;
