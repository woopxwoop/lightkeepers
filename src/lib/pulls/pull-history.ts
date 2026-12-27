/**
 * One account's saved pulls, and how new reads join them.
 *
 * Merging only adds. Each read claims to hold every pull between its first
 * and last on a banner. `completeRanges` believes that claim while the read
 * held every pull we know of there. Once another read shows one it lacked,
 * either it had a hole or the other made up pull IDs, and we can't tell which.
 *
 * Reads join only when they overlap. Side by side, pulls could be missing
 * between them. So anything that sends a history in pieces must repeat the
 * last pull of each banner at the start of its next piece.
 *
 * A read that is doubted once stays doubted, because pulls are never removed.
 * So it is dropped on the spot, which keeps `reads` short and changes nothing.
 *
 * A hole that no other read fills can't be seen here.
 */
import {
  comparePullIds,
  WISH_BANNERS,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";

export type PullRange = { first: string; last: string };

/** What one read claimed to cover on a banner, and how many pulls it held. */
export type PullRead = PullRange & { banner: WishBanner; count: number };

export type PullHistory = {
  uid: string;
  /** Oldest first, all banners together. */
  pulls: readonly Pull[];
  /** The reads still believed, in a fixed order, without repeats. */
  reads: readonly PullRead[];
};

export type MergeResult =
  | {
      ok: true;
      history: PullHistory;
      added: number;
    }
  | { ok: false; reason: "other-account" | "conflict" };

export function emptyPullHistory(uid: string): PullHistory {
  return { uid, pulls: [], reads: [] };
}

export function inRange(range: PullRange, id: string): boolean {
  return (
    comparePullIds(range.first, id) <= 0 && comparePullIds(id, range.last) <= 0
  );
}

const DAY_MS = 86_400_000;

/** The earliest and latest time given for a pull, or null when they are over a day apart. */
function sameTime(a: Pull, b: Pull): Pick<Pull, "time" | "latestTime"> | null {
  const times = [a, b].flatMap((p) => [p.time, p.latestTime ?? p.time]).sort();
  const time = times[0];
  const latestTime = times[times.length - 1];
  const ms = (value: string) => Date.parse(`${value.replace(" ", "T")}Z`);
  // Trackers get time zones wrong, but never by more than a day.
  if (ms(latestTime) - ms(time) > DAY_MS) return null;
  return time === latestTime ? { time } : { time, latestTime };
}

/** The same pull from two sources, or null when they disagree on what it was. */
function samePull(a: Pull, b: Pull): Pull | null {
  if (a.banner !== b.banner || a.rank !== b.rank) return null;
  if (a.itemId && b.itemId && a.itemId !== b.itemId) return null;
  const times = sameTime(a, b);
  return times && { ...a, itemId: a.itemId || b.itemId, ...times };
}

function readsOf(batch: PullBatch): PullRead[] {
  return Object.values(WISH_BANNERS).flatMap((banner) => {
    const ids = batch.pulls
      .filter((pull) => pull.banner === banner)
      .map((pull) => pull.id);
    const sorted = [...new Set(ids)].sort(comparePullIds);
    const first = sorted[0];
    const last = sorted.at(-1);
    return first && last ? [{ banner, first, last, count: sorted.length }] : [];
  });
}

function addReads(
  saved: readonly PullRead[],
  added: readonly PullRead[],
): PullRead[] {
  const reads = new Map(
    [...saved, ...added].map((read) => [
      [read.banner, read.first, read.last, read.count].join(),
      read,
    ]),
  );
  return [...reads.values()].sort(
    (a, b) =>
      Number(a.banner) - Number(b.banner) ||
      comparePullIds(a.first, b.first) ||
      comparePullIds(a.last, b.last) ||
      a.count - b.count,
  );
}

/** Past this many on one banner, reads that overlap are saved as one. */
export const MAX_READS = 100;

/** Drops reads that say nothing: doubted ones, and those with a single pull. */
function usefulReads(
  pulls: readonly Pull[],
  reads: readonly PullRead[],
): PullRead[] {
  return Object.values(WISH_BANNERS).flatMap((banner) => {
    const complete = completeReads(pulls, reads, banner);
    // Joined reads are doubted together, so a later disagreement can turn more
    // counts into minimums. It can't make one exact.
    return complete.length > MAX_READS
      ? joinReads(pulls, complete, banner)
      : complete;
  });
}

/** Where each pull of a banner stands, by ID. */
function positions(pulls: readonly Pull[], banner: WishBanner) {
  const ids = pulls.filter((pull) => pull.banner === banner);
  return new Map(ids.map((pull, i) => [pull.id, i]));
}

/** The reads of a banner that held every pull we know of between their ends. */
function completeReads(
  pulls: readonly Pull[],
  reads: readonly PullRead[],
  banner: WishBanner,
): PullRead[] {
  const position = positions(pulls, banner);
  return reads.filter((read) => {
    const first = position.get(read.first);
    const last = position.get(read.last);
    return (
      read.banner === banner &&
      read.count > 1 &&
      first !== undefined &&
      last !== undefined &&
      last - first + 1 === read.count
    );
  });
}

function joinReads(
  pulls: readonly Pull[],
  complete: readonly PullRead[],
  banner: WishBanner,
): PullRead[] {
  const position = positions(pulls, banner);
  return joinRanges(complete).map(({ first, last }) => ({
    banner,
    first,
    last,
    count: position.get(last)! - position.get(first)! + 1,
  }));
}

/** Join ranges that overlap. They come sorted by where they start. */
function joinRanges(ranges: readonly PullRange[]): PullRange[] {
  const joined: PullRange[] = [];
  for (const { first, last } of ranges) {
    const previous = joined.at(-1);
    if (!previous || comparePullIds(first, previous.last) > 0) {
      joined.push({ first, last });
    } else if (comparePullIds(last, previous.last) > 0) {
      previous.last = last;
    }
  }
  return joined;
}

/** The stretches of a banner with no known reason to doubt them. Oldest first, never overlapping. */
export function completeRanges(
  history: PullHistory,
  banner: WishBanner,
): PullRange[] {
  return joinRanges(completeReads(history.pulls, history.reads, banner));
}

/** Add a read to the history. Refuses all of it or takes all of it; never changes its inputs. */
export function mergePulls(
  history: PullHistory,
  batch: PullBatch,
): MergeResult {
  if (batch.uid !== history.uid) return { ok: false, reason: "other-account" };

  const merged = new Map(history.pulls.map((pull) => [pull.id, pull]));
  for (const pull of batch.pulls) {
    const known = merged.get(pull.id);
    const next = known ? samePull(known, pull) : pull;
    if (!next) return { ok: false, reason: "conflict" };
    merged.set(pull.id, next);
  }

  const pulls = [...merged.values()].sort((a, b) => comparePullIds(a.id, b.id));
  const reads = usefulReads(pulls, addReads(history.reads, readsOf(batch)));
  return {
    ok: true,
    history: { uid: history.uid, pulls, reads },
    added: merged.size - history.pulls.length,
  };
}
