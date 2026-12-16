/**
 * Client loader for the emote catalog (`/api/emotes`). Only the emote picker
 * needs it; icons build their URL from the saved ID.
 */
import { CDN_FETCH_TIMEOUT_MS } from "#lib/cdn-fetch.js";
import type { EmoteIndex } from "#lib/types/emote.js";

let pending: Promise<EmoteIndex> | null = null;

/** One shared request; a failed load is forgotten so the next call retries. */
export function loadEmoteIndex(): Promise<EmoteIndex> {
  pending ??= (async () => {
    const res = await fetch("/api/emotes", {
      signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as EmoteIndex;
  })().catch((err) => {
    pending = null;
    throw err;
  });
  return pending;
}
