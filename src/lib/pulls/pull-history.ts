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
 *
 * Pulls from files without IDs have made-up ones (see made-up-id.ts), and a
 * real pull replaces the made-up one it matches. So a read of made-up pulls
 * claims a stretch of time, not of IDs: everything on the banner from its
 * first second to its last. Its ends stay right when its pulls are replaced.
 */
import { isMadeUpId, isMadeUpIdOf, secondOf } from "#lib/pulls/made-up-id.js";
import { joinBanner, type Stretch } from "#lib/pulls/made-up-merge.js";
import { bannerPulls } from "#lib/pulls/pull-order.js";
import {
  comparePullIds,
  WISH_BANNERS,
  type Pull,
  type PullBatch,
  type WishBanner,
} from "#lib/pulls/pull.js";

export type PullRange = { first: string; last: string };

/** From one position in `bannerPulls` to another, both included. */
export type Positions = { from: number; to: number };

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
    const byId = new Map(batch.pulls.map((pull) => [pull.id, pull]));
    const sorted = bannerPulls([...byId.values()], banner);
    const first = sorted[0];
    const last = sorted.at(-1);
    if (!first || !last) return [];
    return [{ banner, first: first.id, last: last.id, count: sorted.length }];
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
    const ordered = bannerPulls(pulls, banner);
    const complete = completeReads(ordered, reads, banner);
    // Joined reads are doubted together, so a later disagreement can turn more
    // counts into minimums. It can't make one exact.
    return complete.length > MAX_READS
      ? fewerReads(ordered, complete, banner)
      : complete.map(({ read }) => read);
  });
}

/** A read, and where its pulls stand in `bannerPulls`. */
type PlacedRead = Positions & { read: PullRead };

function placeRead(
  pulls: readonly Pull[],
  positions: ReadonlyMap<string, number>,
  { first, last }: PullRange,
): Positions | null {
  if (!isMadeUpId(first)) {
    const from = positions.get(first);
    const to = positions.get(last);
    return from === undefined || to === undefined ? null : { from, to };
  }
  const start = secondOf(first);
  const end = secondOf(last);
  const inside = (pull: Pull) => start <= pull.time && pull.time <= end;
  const from = pulls.findIndex(inside);
  const to = pulls.findLastIndex(inside);
  // Trackers that disagree on times can put another pull in between.
  return from >= 0 && pulls.slice(from, to + 1).every(inside)
    ? { from, to }
    : null;
}

/** The reads of a banner that held every pull we know of between their ends. */
function completeReads(
  pulls: readonly Pull[],
  reads: readonly PullRead[],
  banner: WishBanner,
): PlacedRead[] {
  const positions = new Map(pulls.map((pull, i) => [pull.id, i]));
  return reads.flatMap((read) => {
    if (read.banner !== banner || read.count < 2) return [];
    const at = placeRead(pulls, positions, read);
    return at && at.to - at.from + 1 === read.count ? [{ ...at, read }] : [];
  });
}

/** Join what overlaps. Reads of made-up pulls can't be joined, so keep the longest. */
function fewerReads(
  pulls: readonly Pull[],
  complete: readonly PlacedRead[],
  banner: WishBanner,
): PullRead[] {
  const timed = complete.filter(({ read }) => isMadeUpId(read.first));
  const joined = joinPlaced(
    pulls,
    complete.filter(({ read }) => !isMadeUpId(read.first)),
  );
  const longest = timed
    .map(({ read }) => read)
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_READS);
  return addReads(
    longest,
    joined.map(({ from, to }) => ({
      banner,
      first: pulls[from].id,
      last: pulls[to].id,
      count: to - from + 1,
    })),
  );
}

/**
 * Whether two reads share a pull for certain. With made-up IDs, a second that
 * is at the end of both may be a different part of a ten-pull in each.
 */
function overlap(pulls: readonly Pull[], a: PlacedRead, b: PlacedRead) {
  const from = Math.max(a.from, b.from);
  const to = Math.min(a.to, b.to);
  if (from > to) return false;
  if (!isMadeUpId(a.read.first) && !isMadeUpId(b.read.first)) return true;
  const inner = ({ from: start, to: end }: Positions, time: string) =>
    pulls[start].time < time && time < pulls[end].time;
  return pulls
    .slice(from, to + 1)
    .some(({ time }) => inner(a, time) || inner(b, time));
}

function joinPlaced(
  pulls: readonly Pull[],
  reads: readonly PlacedRead[],
): Positions[] {
  const groups: PlacedRead[][] = [];
  for (const read of reads) {
    const touching = groups.filter((group) =>
      group.some((other) => overlap(pulls, read, other)),
    );
    const joined = [read, ...touching.flat()];
    for (const group of touching) groups.splice(groups.indexOf(group), 1);
    groups.push(joined);
  }
  return groups
    .map((group) => ({
      from: Math.min(...group.map(({ from }) => from)),
      to: Math.max(...group.map(({ to }) => to)),
    }))
    .sort((a, b) => a.from - b.from || b.to - a.to);
}

/** The stretches of a banner with no known reason to doubt them. Oldest first. */
export function completePositions(
  history: PullHistory,
  banner: WishBanner,
): { pulls: Pull[]; ranges: Positions[] } {
  const pulls = bannerPulls(history.pulls, banner);
  const complete = completeReads(pulls, history.reads, banner);
  return { pulls, ranges: joinPlaced(pulls, complete) };
}

/** The same, by the IDs at their ends. */
export function completeRanges(
  history: PullHistory,
  banner: WishBanner,
): PullRange[] {
  const { pulls, ranges } = completePositions(history, banner);
  return ranges.map(({ from, to }) => ({
    first: pulls[from].id,
    last: pulls[to].id,
  }));
}

/** Where the saved reads leave no room for another pull. */
function trustedStretches(
  history: PullHistory,
  banner: WishBanner,
  madeUpOnly: boolean,
): Stretch[] {
  const pulls = bannerPulls(history.pulls, banner);
  return completeReads(pulls, history.reads, banner)
    .filter(({ read }) => !madeUpOnly || isMadeUpId(read.first))
    .map(({ from, to }) => ({ from: pulls[from].time, to: pulls[to].time }));
}

/** Join pulls when some have made-up IDs. Null when they can't be one account's. */
function joinMadeUp(
  history: PullHistory,
  saved: readonly Pull[],
  incoming: readonly Pull[],
  whole: readonly Pull[],
): Pull[] | null {
  const out: Pull[] = [];
  for (const banner of Object.values(WISH_BANNERS)) {
    const read = bannerPulls(whole, banner);
    const mine = saved.filter((pull) => pull.banner === banner);
    if (read.length === 0) {
      out.push(...mine);
      continue;
    }
    const joined = joinBanner(
      mine,
      incoming,
      banner,
      trustedStretches(history, banner, !isMadeUpId(read[0].id)),
      { from: read[0].time, to: read[read.length - 1].time },
    );
    if (!joined) return null;
    out.push(...joined);
  }
  return out;
}

/** Add a read to the history. Refuses all of it or takes all of it; never changes its inputs. */
export function mergePulls(
  history: PullHistory,
  batch: PullBatch,
): MergeResult {
  if (batch.uid !== history.uid) return { ok: false, reason: "other-account" };
  const conflict: MergeResult = { ok: false, reason: "conflict" };

  const madeUp = batch.pulls.filter((pull) => isMadeUpId(pull.id));
  if (madeUp.length > 0) {
    // A read has IDs for all of its pulls or for none.
    if (madeUp.length < batch.pulls.length) return conflict;
    if (!madeUp.every((pull) => isMadeUpIdOf(pull.id, pull))) return conflict;
  }

  const merged = new Map(history.pulls.map((pull) => [pull.id, pull]));
  const fresh = new Map<string, Pull>();
  for (const pull of batch.pulls) {
    if (madeUp.length > 0) {
      const same = fresh.get(pull.id);
      if (same && !samePull(same, pull)) return conflict;
      fresh.set(pull.id, pull);
      continue;
    }
    const known = merged.get(pull.id) ?? fresh.get(pull.id);
    const next = known ? samePull(known, pull) : pull;
    if (!next) return conflict;
    (merged.has(pull.id) ? merged : fresh).set(pull.id, next);
  }

  const saved = [...merged.values()];
  const added = [...fresh.values()];
  const joined =
    madeUp.length > 0 || saved.some((pull) => isMadeUpId(pull.id))
      ? joinMadeUp(history, saved, added, batch.pulls)
      : [...saved, ...added];
  if (!joined) return conflict;

  const pulls = joined.sort((a, b) => comparePullIds(a.id, b.id));
  const reads = usefulReads(pulls, addReads(history.reads, readsOf(batch)));
  return {
    ok: true,
    history: { uid: history.uid, pulls, reads },
    added: pulls.length - history.pulls.length,
  };
}
