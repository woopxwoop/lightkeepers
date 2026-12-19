/** Client loader for Theater seasons (`/api/theater`). Only its page needs it. */
import { CDN_FETCH_TIMEOUT_MS } from "#lib/cdn-fetch.js";
import type { TheaterSeason } from "#lib/types/theater.js";

let pending: Promise<TheaterSeason[]> | null = null;

/** One shared request; a failed load is forgotten so the next call retries. */
export function loadTheaterSeasons(): Promise<TheaterSeason[]> {
  pending ??= (async () => {
    const res = await fetch("/api/theater", {
      signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as TheaterSeason[];
  })().catch((err) => {
    pending = null;
    throw err;
  });
  return pending;
}
