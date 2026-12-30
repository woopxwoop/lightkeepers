/** Client loader for redemption codes (`/api/codes`). Only the sheet needs it. */
import { CDN_FETCH_TIMEOUT_MS } from "#lib/cdn-fetch.js";
import type { CodesFile } from "#lib/codes/redemption-codes.js";

/** Asks every time: codes come and go while a tab stays open. */
export async function loadRedemptionCodes(): Promise<CodesFile> {
  const res = await fetch("/api/codes", {
    signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CodesFile;
}
