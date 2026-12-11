/**
 * Talent / constellation icons from a character kit, via the same-origin
 * proxy (CDN kits have no browser CORS). Cached per name_id for the session.
 */

import { resolve } from "$app/paths";
import {
  kitIconsFromCharacterKit,
  type InvestmentBuildKitIcons,
} from "#lib/investment/investment-build-card.js";
import type { CharacterKit } from "#lib/types/character-kit.js";

const cache = new Map<string, InvestmentBuildKitIcons>();
const pending = new Map<string, Promise<InvestmentBuildKitIcons>>();

/**
 * How long a failed load is remembered. Rows ask again every time they
 * scroll back into view; without this a failing kit (e.g. a 429) is
 * refetched in a loop and keeps the caller over its rate limit.
 */
const KIT_FAILURE_MEMORY_MS = 30_000;
const failedAt = new Map<string, number>();

export function getCharacterKitIconsCached(
  nameId: string,
): InvestmentBuildKitIcons | null {
  return cache.get(nameId) ?? null;
}

export function loadCharacterKitIcons(
  nameId: string,
): Promise<InvestmentBuildKitIcons> {
  const hit = cache.get(nameId);
  if (hit) return Promise.resolve(hit);
  const existing = pending.get(nameId);
  if (existing) return existing;
  const failed = failedAt.get(nameId);
  if (failed != null && Date.now() - failed < KIT_FAILURE_MEMORY_MS) {
    return Promise.reject(new Error("kit failed recently"));
  }

  const req = (async () => {
    try {
      const res = await fetch(
        resolve(`api/character-kit/${encodeURIComponent(nameId)}`),
      );

      if (!res.ok) throw new Error(`kit ${res.status}`);

      const icons = kitIconsFromCharacterKit(
        (await res.json()) as CharacterKit,
      );

      cache.set(nameId, icons);
      failedAt.delete(nameId);
      return icons;
    } catch (err) {
      failedAt.set(nameId, Date.now());
      throw err;
    } finally {
      pending.delete(nameId);
    }
  })();
  pending.set(nameId, req);
  return req;
}
