/**
 * Client loader for the Characters drawer pane. Uses the existing public
 * routes (`/api/character-kit`, `/api/character-summary`) that the full
 * character page reads through SSR, memoized per name_id so flicking back and
 * forth through the list never refetches.
 */
import type { CharacterKit } from "#lib/types/character-kit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import { simCharacterKey } from "#lib/utils.js";

export type PaneData = {
  kit: CharacterKit;
  builds: CharacterIndex | null;
  buildsUnavailable: boolean;
};

const cache = new Map<string, Promise<PaneData>>();

/** Wait before the one retry after a 429 (rate limited). */
const RATE_LIMIT_RETRY_MS = 3_000;

/** Fetch, retrying once after a short wait when the server says 429. */
async function fetchRetryingOnce(url: string): Promise<Response> {
  const res = await fetch(url);
  if (res.status !== 429) return res;
  await new Promise((r) => setTimeout(r, RATE_LIMIT_RETRY_MS));
  return fetch(url);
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

export function loadPaneData(nameId: string): Promise<PaneData> {
  let pending = cache.get(nameId);
  if (!pending) {
    pending = fetchKit(nameId).then(async (kit) => ({
      kit,
      ...(await fetchBuilds(kit)),
    }));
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
