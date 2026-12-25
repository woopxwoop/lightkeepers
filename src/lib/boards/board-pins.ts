/**
 * Build-your-board state (ADR-0014): the best board, the player's pinned
 * slots, the board those pins produce, and each slot's offer list.
 *
 * Mode-agnostic: a mode hands in `solve(pins)` (its solver with seats fixed)
 * and a ranked candidate list per slot. The offer rule lives here: a team is
 * offered only when pinning it keeps as many seats filled and requires
 * no more missing characters than the best board has.
 */

import type { SlotPins } from "#lib/boards/solver.js";

type PinTeam = { team_key: string | null; members: string[] | null };

export type PinSeat<TTeam extends PinTeam = PinTeam> = {
  slot: string;
  team: TTeam;
  missingCharacters: string[];
};

export type PinBoard<TSeat extends PinSeat = PinSeat> = {
  assignments: TSeat[];
  unfilled: string[];
};

export type SlotAlternative<TSeat extends PinSeat = PinSeat> = {
  team: TSeat["team"];
  /** The board you get by using this team here. */
  board: PinBoard<TSeat>;
  /** Other slots whose team differs from the current board. */
  changes: string[];
  inUse: boolean;
  /** Ranked first of everything offered here. */
  best: boolean;
};

/** How a slot of the current board relates to the best board. */
export type SlotMark = {
  state: "pick" | "adjusted" | null;
  /** Characters seated here who were not here on the best board. */
  movedIn: string[];
};

/** Most alternatives a slot lists, besides the team in use. */
export const SLOT_ALTERNATIVES_LIMIT = 8;

export function seatFor<TSeat extends PinSeat>(
  board: PinBoard<TSeat> | undefined,
  slot: string,
): TSeat | undefined {
  return board?.assignments.find((seat) => seat.slot === slot);
}

function seatKey(board: PinBoard | undefined, slot: string): string | null {
  return seatFor(board, slot)?.team.team_key ?? null;
}

export function boardMissingCount(board: PinBoard): number {
  return board.assignments.reduce(
    (sum, seat) => sum + seat.missingCharacters.length,
    0,
  );
}

/** No more gaps or missing characters than the best board. */
export function isOfferableBoard(
  board: PinBoard,
  maxMissing: number,
  maxGaps = 0,
): boolean {
  return (
    board.unfilled.length <= maxGaps && boardMissingCount(board) <= maxMissing
  );
}

export function hasPins(pins: SlotPins): boolean {
  return Object.values(pins).some((key) => key != null);
}

/**
 * Every team offered for `slot` with the other pins held, best first, the
 * team in use included once (`inUse`). `candidates` are ranked by the mode;
 * the in-use team is added at the front if the ranking missed it.
 */
export function slotAlternatives<TSeat extends PinSeat>(input: {
  slot: string;
  slots: readonly string[];
  pins: SlotPins;
  current: PinBoard<TSeat>;
  candidates: readonly PinTeam[];
  solve: (pins: SlotPins) => PinBoard<TSeat> | undefined;
  maxMissing: number;
  limit?: number;
}): SlotAlternative<TSeat>[] {
  const { slot, slots, pins, current, solve, maxMissing } = input;
  const limit = input.limit ?? SLOT_ALTERNATIVES_LIMIT;
  const inUse = seatFor(current, slot);
  const inUseKey = inUse?.team.team_key ?? null;
  const list: SlotAlternative<TSeat>[] = [];
  const seen = new Set<string>();
  let others = 0;

  const inUseEntry = (best: boolean): SlotAlternative<TSeat> | null =>
    inUse
      ? { team: inUse.team, board: current, changes: [], inUse: true, best }
      : null;

  for (const candidate of input.candidates) {
    const key = candidate.team_key;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (key === inUseKey) {
      const entry = inUseEntry(list.length === 0);
      if (entry) list.push(entry);
      continue;
    }
    if (others >= limit) continue;
    const board = solve({ ...pins, [slot]: key });
    if (!board || !isOfferableBoard(board, maxMissing, current.unfilled.length))
      continue;
    const seat = seatFor(board, slot);
    if (seat?.team.team_key !== key) continue;
    list.push({
      team: seat.team,
      board,
      changes: slots.filter(
        (other) =>
          other !== slot && seatKey(board, other) !== seatKey(current, other),
      ),
      inUse: false,
      best: list.length === 0,
    });
    others += 1;
  }

  if (inUseKey && !seen.has(inUseKey)) {
    const entry = inUseEntry(false);
    if (entry) list.unshift(entry);
  }
  return list;
}

/** "Your pick" / "Adjusted" plus who moved in, per slot. */
export function slotMarks(
  best: PinBoard | undefined,
  current: PinBoard | undefined,
  pins: SlotPins,
  slots: readonly string[],
): Record<string, SlotMark> {
  const marks: Record<string, SlotMark> = {};
  for (const slot of slots) {
    const before = seatFor(best, slot);
    const after = seatFor(current, slot);
    const changed =
      (before?.team.team_key ?? null) !== (after?.team.team_key ?? null);
    if (pins[slot] != null) {
      marks[slot] = { state: "pick", movedIn: [] };
    } else if (changed && after) {
      const previous = new Set(before?.team.members ?? []);
      marks[slot] = {
        state: "adjusted",
        movedIn: (after.team.members ?? []).filter(
          (member) => !previous.has(member),
        ),
      };
    } else {
      marks[slot] = { state: null, movedIn: [] };
    }
  }
  return marks;
}

/**
 * Pins after using `teamKey` in `slot`. Using the best board's own team with
 * nothing else pinned is a reset, not a pick.
 */
export function pinTeam(
  pins: SlotPins,
  slot: string,
  teamKey: string,
  best: PinBoard | undefined,
): SlotPins {
  const others = Object.fromEntries(
    Object.entries(pins).filter(
      ([other, key]) => other !== slot && key != null,
    ),
  );
  if (!hasPins(others) && seatKey(best, slot) === teamKey) return {};
  return { ...others, [slot]: teamKey };
}

export function pinsKey(pins: SlotPins): string {
  return Object.entries(pins)
    .filter(([, key]) => key != null)
    .map(([slot, key]) => `${slot}=${key}`)
    .sort()
    .join(",");
}
