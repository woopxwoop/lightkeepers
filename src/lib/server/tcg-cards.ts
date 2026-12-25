/**
 * Server fetch for TCG card availability manifest.
 * Source: `characters/tcg-cards.json` on the asset CDN.
 */
import { LRUCache } from "#lib/server/cache.js";
import { fetchOptionalCdnFile } from "#lib/server/cdn-file.js";
import {
  mergeTcgCardNameIds,
  tcgCardsPayloadFromCdn,
  type TcgCardsFile,
} from "#lib/characters/tcg-cards.js";

const CDN_TCG_CARDS = "https://api.lightkeepers.moe/characters/tcg-cards.json";

export type TcgCardsPayload = TcgCardsFile & {
  /**
   * True when the CDN manifest is missing or malformed — only manuals are
   * known; clients should still probe other characters until a real list exists.
   */
  provisional?: boolean;
};

const cache = new LRUCache<TcgCardsPayload>(1, 15 * 60 * 1000, {
  redisNamespace: "tcg-cards",
});

async function fetchTcgCardsFile(): Promise<TcgCardsPayload> {
  const res = await fetchOptionalCdnFile(CDN_TCG_CARDS, "tcg-cards CDN");
  if (!res) return { name_ids: mergeTcgCardNameIds([]), provisional: true };
  return tcgCardsPayloadFromCdn(await res.json());
}

export async function getTcgCardsFile(): Promise<TcgCardsPayload> {
  return cache.getOrSet("tcg-cards", fetchTcgCardsFile);
}
