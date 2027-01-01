/** The new-code mark on the Codes button (ADR-0046). */
import { writable, type Readable } from "svelte/store";
import { loadRedemptionCodes } from "#lib/app/redemption-codes.js";
import {
  findNewCodes,
  readKnownCodes,
  rememberCodes,
  summarizeNewCodes,
  type NewCodes,
} from "#lib/codes/codes-seen.js";
import type { CodesFile } from "#lib/codes/redemption-codes.js";

const news = writable<NewCodes | null>(null);
/** Null on the server and until the check is done, so cached HTML never varies. */
export const newCodes: Readable<NewCodes | null> = news;

async function check() {
  try {
    const file = await loadRedemptionCodes();
    const now = Date.now();
    const known = readKnownCodes();
    // A first visit has nothing to compare with: what works today is the start.
    if (known === null) rememberCodes(file, now);
    news.set(summarizeNewCodes(findNewCodes(file, now, known)));
  } catch {
    // Only a hint; the sheet reports its own failures.
  }
}

/** Checks once, after the page has loaded and gone quiet. Returns a cancel. */
export function checkNewCodesWhenIdle(): () => void {
  let cancelIdle = () => {};
  const wait = () => {
    // Safari has no requestIdleCallback.
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(() => void check(), {
        timeout: 5000,
      });
      cancelIdle = () => cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => void check(), 1000);
      cancelIdle = () => clearTimeout(id);
    }
  };
  if (document.readyState === "complete") wait();
  else window.addEventListener("load", wait, { once: true });
  return () => {
    window.removeEventListener("load", wait);
    cancelIdle();
  };
}

/** The player is looking at `file`: clears the mark, returns what was new. */
export function seeCodes(file: CodesFile, now: number): string[] {
  const fresh = findNewCodes(file, now, readKnownCodes());
  rememberCodes(file, now);
  news.set(null);
  return fresh.flatMap(({ codes }) => codes);
}
