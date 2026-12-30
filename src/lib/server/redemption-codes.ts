/**
 * Server fetch for the redemption codes (ADR-0046).
 * Source: `genshin/data/codes.json` on the asset CDN.
 */
import {
  NO_CODES,
  parseCodesFile,
  type CodesFile,
} from "#lib/codes/redemption-codes.js";
import { LRUCache } from "#lib/server/cache.js";
import { fetchOptionalCdnFile } from "#lib/server/cdn-file.js";

const CDN_CODES = "https://api.lightkeepers.moe/genshin/data/codes.json";

/** Shorter than other CDN files: some codes last only a day or two. */
const cache = new LRUCache<CodesFile>(1, 5 * 60 * 1000, {
  redisNamespace: "redemption-codes",
});

export async function fetchRedemptionCodes(): Promise<CodesFile> {
  const res = await fetchOptionalCdnFile(CDN_CODES, "codes CDN");
  // Not there before the first upload, or taken down on purpose.
  if (!res) return NO_CODES;
  // Throwing keeps a malformed file out of the shared cache.
  return parseCodesFile(await res.json());
}

export async function getRedemptionCodes(): Promise<CodesFile> {
  return cache.getOrSet("codes", fetchRedemptionCodes);
}
