/**
 * Joining pulls that have no ID with ones that may be the same.
 *
 * Two pulls are the same when they share banner, second and item, counted:
 * one ten-pull often holds an item twice. A pull with a real ID takes the
 * place of the made-up one it matches. Within a second, one side must hold
 * everything the other does, and a part must be in the same order. Otherwise
 * nothing says which came first, and the import is refused.
 */
import { atPlace, isMadeUpId } from "#lib/pulls/made-up-id.js";
import { bannerPulls, groupBySecond } from "#lib/pulls/pull-order.js";
import { comparePullIds, type Pull, type WishBanner } from "#lib/pulls/pull.js";

/** Between two seconds, both left out: a file may start or end inside one. */
export type Stretch = { from: string; to: string };

const within = (stretches: readonly Stretch[], time: string) =>
  stretches.some(({ from, to }) => from < time && time < to);

/** Trackers leave out items they don't know. */
function sameItem(a: Pull, b: Pull): boolean {
  if (a.rank !== b.rank) return false;
  return !a.itemId || !b.itemId || a.itemId === b.itemId;
}

/**
 * Give each of `few` its own place in `many`, whatever the order. Null when one
 * has no match.
 */
function match(few: readonly Pull[], many: readonly Pull[]): number[] | null {
  const taken = new Set<number>();
  for (const pull of few) {
    const at = many.findIndex((p, i) => !taken.has(i) && sameItem(pull, p));
    if (at < 0) return null;
    taken.add(at);
  }
  return [...taken];
}

/** The same, but in the order they come. */
function matchInOrder(
  few: readonly Pull[],
  many: readonly Pull[],
): number[] | null {
  const places: number[] = [];
  let from = 0;
  for (const pull of few) {
    const at = many.findIndex((p, i) => i >= from && sameItem(pull, p));
    if (at < 0) return null;
    places.push(at);
    from = at + 1;
  }
  return places;
}

/** Fill in an item one side didn't know. */
function named(pull: Pull, same: Pull): Pull {
  return pull.itemId ? pull : { ...pull, itemId: same.itemId };
}

/** Real pulls in the places given, made-up ones in the rest. */
function fill(
  items: readonly Pull[],
  places: readonly number[],
  real: readonly Pull[],
): Pull[] {
  const taken = new Set(places);
  return [
    ...real,
    ...items.flatMap((pull, i) => (taken.has(i) ? [] : atPlace(pull, i))),
  ];
}

/** One second of one banner. Null when neither side holds the other. */
function joinSecond(
  saved: readonly Pull[],
  incoming: readonly Pull[],
): Pull[] | null {
  const inSaved = match(incoming, saved);
  if (inSaved) {
    const out = [...saved];
    inSaved.forEach((at, i) => (out[at] = named(saved[at], incoming[i])));
    return out;
  }
  const places = matchInOrder(saved, incoming);
  if (!places) return null;
  const items = [...incoming];
  places.forEach((at, i) => (items[at] = named(incoming[at], saved[i])));
  const isReal = (_: unknown, i: number) => !isMadeUpId(saved[i].id);
  const real = saved.map((pull, i) => named(pull, incoming[places[i]]));
  return fill(items, places.filter(isReal), real.filter(isReal));
}

/** The same with new pulls that have real IDs, which replace made-up ones. */
function replaceSecond(
  saved: readonly Pull[],
  incoming: readonly Pull[],
): Pull[] | null {
  const known = saved.filter((pull) => !isMadeUpId(pull.id));
  const madeUp = saved.filter((pull) => isMadeUpId(pull.id));
  const inOrder = (pulls: Pull[]) =>
    [...known, ...pulls].sort((a, b) => comparePullIds(a.id, b.id));
  // All of them are replaced, or some are and the rest keep their places.
  const inIncoming = match(madeUp, incoming);
  if (inIncoming) {
    const all = [...incoming];
    inIncoming.forEach((at, i) => (all[at] = named(all[at], madeUp[i])));
    return inOrder(all);
  }
  // The items keep their order, and each real pull is placed again: a part of
  // a ten-pull can fit in more than one place.
  const real = inOrder([...incoming]);
  const places = matchInOrder(real, saved);
  if (!places || real.length > saved.length) return null;
  return fill(
    saved,
    places,
    real.map((pull, i) => named(pull, saved[places[i]])),
  );
}

/**
 * Join new pulls of one banner with the saved ones. They are all made up, or
 * all real and not saved yet. Null when they can't be from one account.
 *
 * `trusted` are the stretches where nothing saved should be missing. When the
 * new pulls add some there, and also lack some the banner has, they tell of
 * another history.
 */
export function joinBanner(
  saved: readonly Pull[],
  incoming: readonly Pull[],
  banner: WishBanner,
  trusted: readonly Stretch[],
  span: Stretch,
): Pull[] | null {
  const before = groupBySecond(bannerPulls(saved, banner));
  const groups = groupBySecond(bannerPulls(incoming, banner));
  const out: Pull[] = [];
  let extra = false;
  let missing = false;
  for (const [time, mine] of before) {
    const theirs = groups.get(time) ?? [];
    const allMadeUp = theirs.every((pull) => isMadeUpId(pull.id));
    const joined = allMadeUp
      ? joinSecond(mine, theirs)
      : replaceSecond(mine, theirs);
    if (!joined) return null;
    out.push(...joined);
    if (joined.length > mine.length) extra ||= within(trusted, time);
    // Real pulls that were saved before aren't in `incoming`.
    const known = allMadeUp
      ? mine.length
      : mine.filter((pull) => isMadeUpId(pull.id)).length;
    if (known > theirs.length) missing ||= within([span], time);
  }
  for (const [time, theirs] of groups) {
    if (before.has(time)) continue;
    out.push(...theirs);
    extra ||= within(trusted, time);
  }
  return extra && missing ? null : out;
}
