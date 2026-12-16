/**
 * Client loader for the Characters drawer pane. Uses the existing public
 * routes (`/api/character-kit`, `/api/character-summary`) that the full
 * character page reads through SSR, memoized per name_id so flicking back and
 * forth through the list never refetches.
 */
import type { CharacterKit } from "#lib/types/character-kit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import {
  mergeTravelerKits,
  travelerElementKitId,
} from "#lib/characters/traveler-kits.js";
import { CDN_FETCH_TIMEOUT_MS, withDeadline } from "#lib/cdn-fetch.js";
import { TRAVELER_GUIDE_ELEMENTS, simCharacterKey } from "#lib/utils.js";

export type PaneData = {
  kit: CharacterKit;
  builds: CharacterIndex | null;
  buildsUnavailable: boolean;
  /** Element → kit for the Traveler's element picker; empty for anyone else. */
  travelerKits: Record<string, CharacterKit>;
};

const cache = new Map<string, Promise<PaneData>>();

/** Wait before the one retry after a 429 (rate limited). */
const RATE_LIMIT_RETRY_MS = 3_000;

/** A stalled request or body fails instead of holding the drawer on Loading. */
const boundedFetch = withDeadline(
  (input, init) => fetch(input, init),
  CDN_FETCH_TIMEOUT_MS,
);

/** Fetch, retrying once after a short wait when the server says 429. */
async function fetchRetryingOnce(url: string): Promise<Response> {
  const res = await boundedFetch(url);
  if (res.status !== 429) return res;
  await new Promise((r) => setTimeout(r, RATE_LIMIT_RETRY_MS));
  return boundedFetch(url);
}

async function fetchKit(nameId: string): Promise<CharacterKit> {
  const res = await fetchRetryingOnce(
    `/api/character-kit/${encodeURIComponent(nameId)}`,
  );
  if (!res.ok) throw new Error(`kit ${res.status}`);
  return (await res.json()) as CharacterKit;
}

async function fetchBuilds(
  kit: CharacterKit,
): Promise<Pick<PaneData, "builds" | "buildsUnavailable">> {
  const key = simCharacterKey(kit);
  try {
    const res = await fetchRetryingOnce(
      `/api/character-summary/${encodeURIComponent(key)}`,
    );
    if (res.status === 404) return { builds: null, buildsUnavailable: false };
    if (!res.ok) return { builds: null, buildsUnavailable: true };
    return {
      builds: (await res.json()) as CharacterIndex,
      buildsUnavailable: false,
    };
  } catch {
    return { builds: null, buildsUnavailable: true };
  }
}

/**
 * Every Traveler element that has a kit. A missing one (404) is skipped for
 * good; one that failed to load is left out and reported as `incomplete`.
 */
async function fetchTravelerKits(
  base: CharacterKit,
): Promise<{ kits: Record<string, CharacterKit>; incomplete: boolean }> {
  if (!base.is_traveler) return { kits: {}, incomplete: false };
  let incomplete = false;
  const byElement: Record<string, CharacterKit> = {};
  await Promise.all(
    TRAVELER_GUIDE_ELEMENTS.map(async (element) => {
      const id = travelerElementKitId(base.name_id, element);
      try {
        const res = await fetchRetryingOnce(
          `/api/character-kit/${encodeURIComponent(id)}`,
        );
        if (res.ok) byElement[element] = (await res.json()) as CharacterKit;
        else if (res.status !== 404) incomplete = true;
      } catch {
        incomplete = true;
      }
    }),
  );
  return { kits: mergeTravelerKits(base, byElement), incomplete };
}

export function loadPaneData(nameId: string): Promise<PaneData> {
  let pending = cache.get(nameId);
  if (!pending) {
    pending = fetchKit(nameId).then(async (kit) => {
      const [builds, traveler] = await Promise.all([
        fetchBuilds(kit),
        fetchTravelerKits(kit),
      ]);
      // Show what did load, but let the next selection try the rest again.
      if (builds.buildsUnavailable || traveler.incomplete) cache.delete(nameId);
      return { kit, ...builds, travelerKits: traveler.kits };
    });
    // A failed load must not stick: the next selection retries.
    pending.catch(() => cache.delete(nameId));
    cache.set(nameId, pending);
  }
  return pending;
}

/** Warm the cache on hover/focus so the pane usually opens already filled. */
export function prefetchPaneData(nameId: string): void {
  void loadPaneData(nameId).catch(() => {});
}
