/**
 * Client calls for the player's pull history (ADR-0043). Nothing is cached or
 * kept in the browser: the server joins every import with what it has, so the
 * page reads the result back instead of working it out.
 */
import { isMadeUpId } from "#lib/pulls/made-up-id.js";
import {
  emptyPullHistory,
  mergePulls,
  type PullHistory,
} from "#lib/pulls/pull-history.js";
import {
  comparePullIds,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";

export class PullsError extends Error {
  /** The pulls disagree with the ones saved for that game account. */
  get conflict(): boolean {
    return this.message === CONFLICT;
  }
}

const SIGNED_OUT = "Your sign-in changed. Reload the page.";
const CONFLICT = "These pulls don't match the ones already saved.";

function messageFor(status: number): string {
  if (status === 401 || status === 403) return SIGNED_OUT;
  if (status === 409) return CONFLICT;
  if (status === 429) return "Too many tries. Wait a minute.";
  if (status === 400) return "This file can't be saved.";
  return "Could not save your pulls. Try again.";
}

/** The histories of `account`, one per game UID. Refuses another account's. */
export async function loadPullHistories(
  account: string,
): Promise<PullHistory[]> {
  const res = await fetch("/api/pulls").catch(() => null);
  if (!res?.ok) throw new PullsError(messageFor(res?.status ?? 0));
  const body = (await res.json().catch(() => null)) as {
    account: string;
    histories: PullHistory[];
  } | null;
  if (!body) throw new PullsError(messageFor(0));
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
  // Pulls without IDs go in one piece (MAX_PULLS_WITHOUT_IDS).
  if (pulls.some((pull) => isMadeUpId(pull.id))) return [[...pulls]];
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
 * Refuse a conflict before the first of several requests. The server refuses
 * each request whole, but the ones before it would stay saved.
 */
async function requireNoConflict(
  account: string,
  batches: readonly PullBatch[],
): Promise<void> {
  const saved = await loadPullHistories(account);
  const histories = new Map(saved.map((history) => [history.uid, history]));
  for (const batch of batches) {
    const { uid } = batch;
    const known = histories.get(uid) ?? emptyPullHistory(uid);
    const merged = mergePulls(known, batch);
    if (!merged.ok) throw new PullsError(CONFLICT);
    // A file can list one game account twice.
    histories.set(uid, merged.history);
  }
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
  const requests = batches.flatMap(({ uid, pulls }) =>
    pullPieces(pulls).map((piece) => ({ account, uid, pulls: piece })),
  );
  if (requests.length > 1) await requireNoConflict(account, batches);
  let total = 0;
  for (const request of requests) {
    const res = await fetch("/api/pulls", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    }).catch(() => null);
    if (!res?.ok) throw new PullsError(messageFor(res?.status ?? 0));
    // The connection can still fail while the answer is read.
    const saved = (await res.json().catch(() => null)) as {
      added: number;
    } | null;
    if (!saved) throw new PullsError(messageFor(0));
    total += saved.added;
  }
  return total;
}

/** Remove everything saved for one game account. */
export async function removePullHistory(
  account: string,
  uid: string,
): Promise<void> {
  const res = await fetch("/api/pulls", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account, uid }),
  }).catch(() => null);
  if (res?.ok) return;
  throw new PullsError(
    res?.status === 401 || res?.status === 403
      ? SIGNED_OUT
      : "Could not remove your pulls. Try again.",
  );
}
