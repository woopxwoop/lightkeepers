/**
 * One account's saved pulls, and how new reads join them.
 *
 * Merging only adds. `ranges` are the stretches known to have no missing
 * pulls: a read covers everything between its first and last pull on a banner,
 * and two reads join only when they overlap. Reads that merely sit side by
 * side stay apart, because pulls could be missing between them. So anything
 * that sends a history in pieces must repeat the last pull of each piece at
 * the start of the next.
 *
 * A hole that is already inside someone's file can't be seen here.
 */
import {
  comparePullIds,
  WISH_BANNERS,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";

export type PullRange = { banner: WishBanner; first: string; last: string };

export type PullHistory = {
  uid: string;
  /** Oldest first, all banners together. */
  pulls: readonly Pull[];
  /** Oldest first within a banner. Never overlap. */
  ranges: readonly PullRange[];
};

export type MergeResult =
  | {
      ok: true;
      history: PullHistory;
      added: number;
      /**
       * Pulls only one side has, where both should have them. Above zero, one
       * side had a hole or a tracker made up its own IDs, which counts pulls twice.
       */
      unmatched: number;
    }
  | { ok: false; reason: "other-account" | "conflict" };

export function emptyPullHistory(uid: string): PullHistory {
  return { uid, pulls: [], ranges: [] };
}

function inRange(range: PullRange, pull: Pull): boolean {
  return (
    range.banner === pull.banner &&
    comparePullIds(range.first, pull.id) <= 0 &&
    comparePullIds(pull.id, range.last) <= 0
  );
}

/** The same pull from two sources, or null when they disagree on what it was. */
function samePull(a: Pull, b: Pull): Pull | null {
  if (a.banner !== b.banner || a.rank !== b.rank) return null;
  if (a.itemId && b.itemId && a.itemId !== b.itemId) return null;
  return {
    ...a,
    itemId: a.itemId || b.itemId,
    // Trackers get time zones wrong. Either time will do, as long as the order
    // of the imports doesn't decide it.
    time: a.time < b.time ? a.time : b.time,
  };
}

function batchRanges(pulls: readonly Pull[]): PullRange[] {
  const ranges = new Map<WishBanner, PullRange>();
  for (const { banner, id } of pulls) {
    const range = ranges.get(banner);
    if (!range) {
      ranges.set(banner, { banner, first: id, last: id });
    } else if (comparePullIds(id, range.first) < 0) {
      range.first = id;
    } else if (comparePullIds(id, range.last) > 0) {
      range.last = id;
    }
  }
  return [...ranges.values()];
}

function joinRanges(ranges: readonly PullRange[]): PullRange[] {
  return Object.values(WISH_BANNERS).flatMap((banner) => {
    const joined: PullRange[] = [];
    const sorted = ranges
      .filter((range) => range.banner === banner)
      .sort((a, b) => comparePullIds(a.first, b.first));
    for (const range of sorted) {
      const previous = joined.at(-1);
      if (!previous || comparePullIds(range.first, previous.last) > 0) {
        joined.push({ ...range });
      } else if (comparePullIds(range.last, previous.last) > 0) {
        previous.last = range.last;
      }
    }
    return joined;
  });
}

/** Add a read to the history. Refuses all of it or takes all of it; never changes its inputs. */
export function mergePulls(
  history: PullHistory,
  batch: PullBatch,
): MergeResult {
  if (batch.uid !== history.uid) return { ok: false, reason: "other-account" };

  const saved = new Set(history.pulls.map((pull) => pull.id));
  const merged = new Map(history.pulls.map((pull) => [pull.id, pull]));
  for (const pull of batch.pulls) {
    const known = merged.get(pull.id);
    const next = known ? samePull(known, pull) : pull;
    if (!next) return { ok: false, reason: "conflict" };
    merged.set(pull.id, next);
  }

  const incoming = new Set(batch.pulls.map((pull) => pull.id));
  const incomingRanges = batchRanges(batch.pulls);
  let unmatched = 0;
  for (const pull of merged.values()) {
    const missingFrom = !saved.has(pull.id)
      ? history.ranges
      : !incoming.has(pull.id)
        ? incomingRanges
        : [];
    if (missingFrom.some((range) => inRange(range, pull))) unmatched += 1;
  }

  return {
    ok: true,
    history: {
      uid: history.uid,
      pulls: [...merged.values()].sort((a, b) => comparePullIds(a.id, b.id)),
      ranges: joinRanges([...history.ranges, ...incomingRanges]),
    },
    added: merged.size - saved.size,
    unmatched,
  };
}
