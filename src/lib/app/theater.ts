/** Client loader for Theater seasons (`/api/theater`). Only its page needs it. */
import { CDN_FETCH_TIMEOUT_MS } from "#lib/cdn-fetch.js";
import type { TheaterSeason } from "#lib/types/theater.js";

let pending: Promise<TheaterSeason[]> | null = null;

/** Shares a request in flight; later calls fetch again, so a new season shows. */
export function loadTheaterSeasons(): Promise<TheaterSeason[]> {
  pending ??= (async () => {
    const res = await fetch("/api/theater", {
      signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as TheaterSeason[];
  })().finally(() => {
    pending = null;
  });
  return pending;
}
