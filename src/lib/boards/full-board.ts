/**
 * Exhaustive search for one full board. The solvers' greedy fill can take a
 * team that leaves another slot with nobody, so they fall back to this when
 * no first pick filled every slot.
 */

type Seat<TTeam, TSlot> = { team: TTeam; slot: TSlot };

/**
 * The full board with the highest `rank`, or `null` when none exists.
 * `seatValue` is `null` where a team can't be seated. `rank` must never drop
 * when one of its values rises: branches are cut on that.
 */
export function findFullBoard<
  TTeam extends { members: string[] | null },
  TSlot extends string,
>(
  teams: readonly TTeam[],
  slots: readonly TSlot[],
  pinned: readonly Seat<TTeam, TSlot>[],
  seatValue: (team: TTeam, slot: TSlot) => number | null,
  rank: (values: number[]) => number,
): Seat<TTeam, TSlot>[] | null {
  const pinnedValues: number[] = [];
  for (const { team, slot } of pinned) {
    const value = seatValue(team, slot);
    if (value == null) return null;
    pinnedValues.push(value);
  }

  const open = slots
    .filter((slot) => !pinned.some((seat) => seat.slot === slot))
    .map((slot) => openSlot(teams, slot, seatValue))
    .map((o) => pinned.reduce((left, seat) => without(left, seat.team), o));

  let best: Seat<TTeam, TSlot>[] | null = null;
  let bestRank = Number.NEGATIVE_INFINITY;

  const fill = (
    seats: Seat<TTeam, TSlot>[],
    values: number[],
    open: OpenSlot<TTeam, TSlot>[],
  ): void => {
    // Options are sorted, so the first left in each slot bounds the branch.
    const bounds = [...values];
    for (const { options, left } of open) {
      const first = firstBit(left);
      if (first < 0) return;
      bounds.push(options[first]!.value);
    }
    const bound = rank(bounds);
    if (best && bound <= bestRank) return;
    if (open.length === 0) {
      best = seats;
      bestRank = bound;
      return;
    }
    // The slot with the fewest options first, so dead ends show early.
    const next = open.reduce((a, b) =>
      b.options.length < a.options.length ? b : a,
    );
    const rest = open.filter((o) => o !== next);
    if (rest.some((other) => allShareOne(next, other))) return;
    for (let i = 0; i < next.options.length; i++) {
      if (!(next.left[i >> 5]! & (1 << (i & 31)))) continue;
      const { team, value } = next.options[i]!;
      fill(
        [...seats, { team, slot: next.slot }],
        [...values, value],
        rest.map((o) => without(o, team)),
      );
    }
  };
  fill([...pinned], pinnedValues, open);
  return best;
}

/**
 * A slot's options, best first. `left` has a bit per option still possible;
 * bits keep the search fast when thousands of teams share a few characters.
 */
type OpenSlot<TTeam, TSlot> = {
  slot: TSlot;
  options: { team: TTeam; value: number }[];
  left: Uint32Array;
  withMember: Map<string, Uint32Array>;
};

function openSlot<TTeam extends { members: string[] | null }, TSlot>(
  teams: readonly TTeam[],
  slot: TSlot,
  seatValue: (team: TTeam, slot: TSlot) => number | null,
): OpenSlot<TTeam, TSlot> {
  const options = teams
    .flatMap((team) => {
      const value = seatValue(team, slot);
      return value == null ? [] : [{ team, value }];
    })
    .sort((a, b) => b.value - a.value);
  const words = Math.ceil(options.length / 32);
  const left = new Uint32Array(words);
  const withMember = new Map<string, Uint32Array>();
  options.forEach(({ team }, i) => {
    const bit = 1 << (i & 31);
    left[i >> 5]! |= bit;
    for (const member of team.members ?? []) {
      let mask = withMember.get(member);
      if (!mask) withMember.set(member, (mask = new Uint32Array(words)));
      mask[i >> 5]! |= bit;
    }
  });
  return { slot, options, left, withMember };
}

/** `open` without the options that share a character with `team`. */
function without<TTeam extends { members: string[] | null }, TSlot>(
  open: OpenSlot<TTeam, TSlot>,
  team: TTeam,
): OpenSlot<TTeam, TSlot> {
  const left = open.left.slice();
  for (const member of team.members ?? []) {
    const mask = open.withMember.get(member);
    if (!mask) continue;
    for (let w = 0; w < left.length; w++) left[w]! &= ~mask[w]!;
  }
  return { ...open, left };
}

/**
 * Whether one character is in every option left in both slots, so no two of
 * them fit together. Common when everyone uses the same few supports.
 */
function allShareOne<TTeam extends { members: string[] | null }, TSlot>(
  a: OpenSlot<TTeam, TSlot>,
  b: OpenSlot<TTeam, TSlot>,
): boolean {
  const inAll = (open: OpenSlot<TTeam, TSlot>, member: string): boolean => {
    const mask = open.withMember.get(member);
    return mask != null && open.left.every((word, w) => !(word & ~mask[w]!));
  };
  const members = a.options[firstBit(a.left)]?.team.members ?? [];
  return members.some((member) => inAll(a, member) && inAll(b, member));
}

function firstBit(bits: Uint32Array): number {
  for (let w = 0; w < bits.length; w++) {
    const word = bits[w]!;
    if (word !== 0) return w * 32 + 31 - Math.clz32(word & -word);
  }
  return -1;
}
