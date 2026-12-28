/**
 * The order a banner's pulls were made in. Real IDs go up with time. Pulls with
 * a made-up ID go between them by second, and by their place within it.
 */
import { isMadeUpId, placeOf } from "#lib/pulls/made-up-id.js";
import { comparePullIds, type Pull, type WishBanner } from "#lib/pulls/pull.js";

export function groupBySecond(pulls: readonly Pull[]): Map<string, Pull[]> {
  const seconds = new Map<string, Pull[]>();
  for (const pull of pulls) {
    const group = seconds.get(pull.time);
    if (group) group.push(pull);
    else seconds.set(pull.time, [pull]);
  }
  return seconds;
}

/** Made-up pulls at their places, and the real ones around them. */
function oneSecond(real: readonly Pull[], madeUp: readonly Pull[]): Pull[] {
  const out: Pull[] = [];
  let r = 0;
  let m = 0;
  while (r < real.length || m < madeUp.length) {
    const next = madeUp[m];
    const due = next && (placeOf(next.id) <= out.length || r === real.length);
    out.push(due ? madeUp[m++] : real[r++]);
  }
  return out;
}

/** Oldest first. */
export function bannerPulls(
  pulls: readonly Pull[],
  banner: WishBanner,
): Pull[] {
  const sorted = pulls
    .filter((pull) => pull.banner === banner)
    .sort((a, b) => comparePullIds(a.id, b.id));
  const real = sorted.filter((pull) => !isMadeUpId(pull.id));
  if (real.length === sorted.length) return sorted;

  const madeUp = groupBySecond(sorted.filter((pull) => isMadeUpId(pull.id)));
  const seconds = [...madeUp.keys()];
  const out: Pull[] = [];
  let at = 0;
  for (const time of seconds) {
    // A tracker may have corrected a pull's time. It still belongs here if
    // either of its two times does.
    while (
      at < real.length &&
      real[at].time < time &&
      real[at].latestTime !== time
    ) {
      out.push(real[at++]);
    }
    const same: Pull[] = [];
    while (at < real.length && real[at].time <= time) same.push(real[at++]);
    out.push(...oneSecond(same, madeUp.get(time)!));
  }
  return [...out, ...real.slice(at)];
}
