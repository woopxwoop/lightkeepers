/**
 * Client calls for the player's pull history (ADR-0043). Nothing is cached or
 * kept in the browser: the server joins every import with what it has, so the
 * page reads the result back instead of working it out.
 */
import type { PullHistory } from "#lib/pulls/pull-history.js";
import {
  comparePullIds,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";

export class PullsError extends Error {}

const SIGNED_OUT = "Your sign-in changed. Reload the page.";

function messageFor(status: number): string {
  if (status === 401 || status === 403) return SIGNED_OUT;
  if (status === 409) {
    return "These pulls don't match the ones already saved.";
  }
  if (status === 429) return "Too many tries. Wait a minute.";
  if (status === 400) return "This file can't be saved.";
  return "Could not save your pulls. Try again.";
}

/** The histories of `account`, one per game UID. Refuses another account's. */
export async function loadPullHistories(
  account: string,
): Promise<PullHistory[]> {
  const res = await fetch("/api/pulls");
  if (!res.ok) throw new PullsError(`HTTP ${res.status}`);
  const body = (await res.json()) as {
    account: string;
    histories: PullHistory[];
  };
  if (body.account !== account) throw new PullsError(SIGNED_OUT);
  return body.histories;
}

/**
 * Pulls per request, about 2 MB. The server takes 10 MB, which the largest
 * file could pass once rewritten.
 */
export const PULLS_PER_REQUEST = 20_000;

/**
 * Split a history into requests. Each repeats the last pull of every banner
 * sent before it, or the server couldn't tell that nothing is missing between
 * them (see pull-history.ts).
 */
export function pullPieces(
  pulls: readonly Pull[],
  size = PULLS_PER_REQUEST,
): Pull[][] {
  const sorted = [...pulls].sort((a, b) => comparePullIds(a.id, b.id));
  const last = new Map<WishBanner, Pull>();
  const pieces: Pull[][] = [];
  for (let from = 0; from < sorted.length; from += size) {
    const piece = sorted.slice(from, from + size);
    pieces.push([...last.values(), ...piece]);
    for (const pull of piece) last.set(pull.banner, pull);
  }
  return pieces;
}

/**
 * Save a file's accounts and return how many pulls were new. Every request
 * names the account it is for, so a sign-in from another tab is refused. After
 * a failure, sending the file again is safe: saved pulls are only added to.
 */
export async function savePullBatches(
  account: string,
  batches: readonly PullBatch[],
): Promise<number> {
  let total = 0;
  for (const { uid, pulls } of batches) {
    for (const piece of pullPieces(pulls)) {
      const res = await fetch("/api/pulls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account, uid, pulls: piece }),
      }).catch(() => null);
      if (!res?.ok) throw new PullsError(messageFor(res?.status ?? 0));
      total += ((await res.json()) as { added: number }).added;
    }
  }
  return total;
}
