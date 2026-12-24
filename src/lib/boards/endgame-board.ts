/**
 * One endgame board, two modes (ADR-0014). The per-mode description is data:
 * slots, labels and route. Each mode supplies an `EndgameSolver` (its solver
 * with pins); `buildEndgameBoard` turns that plus the player's pins into what
 * the board renders: the best board, the current one, per-slot offers and
 * "Your pick" / "Adjusted" marks.
 */

import type { SlotPins } from "#lib/boards/solver.js";
import {
  boardMissingCount,
  hasPins,
  isOfferableBoard,
  slotAlternatives,
  slotMarks,
  type PinBoard,
  type PinSeat,
  type SlotAlternative,
  type SlotMark,
} from "#lib/boards/board-pins.js";

export type EndgameMode = "abyss" | "stygian";

export type EndgameModeDescription = {
  mode: EndgameMode;
  title: string;
  slots: readonly string[];
  /** Card heading per slot ("First Half", "Field 1"). */
  slotLabel: Record<string, string>;
  /** Compact form for "Changes F1" tags. */
  slotShort: Record<string, string>;
};

export const ENDGAME_MODES: Record<EndgameMode, EndgameModeDescription> = {
  abyss: {
    mode: "abyss",
    title: "Spiral Abyss",
    slots: ["top", "bottom"],
    slotLabel: { top: "First Half", bottom: "Second Half" },
    slotShort: { top: "1st half", bottom: "2nd half" },
  },
  stygian: {
    mode: "stygian",
    title: "Stygian Onslaught",
    slots: ["top", "middle", "bottom"],
    slotLabel: { top: "Field 1", middle: "Field 2", bottom: "Field 3" },
    slotShort: { top: "F1", middle: "F2", bottom: "F3" },
  },
};

type PinTeam = { team_key: string | null; members: string[] | null };

export type EndgameSolver<TBoard extends PinBoard> = {
  slots: readonly string[];
  /** The mode's own solve (fallbacks included); best board, possibly partial for Stygian video clears. */
  solve: (pins: SlotPins) => TBoard | undefined;
  /**
   * Solve used for offer lists. With `maxMissing` 0 a mode should solve over
   * fully owned teams only, skipping the missing-character fallback.
   */
  offerSolve: (pins: SlotPins, maxMissing: number) => TBoard | undefined;
  /**
   * Ranked teams to try in one slot, skipping anyone in `blocked` (seated in
   * another pinned slot) before the list is cut to size.
   */
  candidates: (
    slot: string,
    maxMissing: number,
    blocked: ReadonlySet<string>,
  ) => readonly PinTeam[];
};

export type EndgameBoardView<TBoard extends PinBoard> = {
  best: TBoard | undefined;
  current: TBoard | undefined;
  /** Pins in effect (dropped when they no longer produce a board). */
  pins: SlotPins;
  alternatives: Record<
    string,
    SlotAlternative<TBoard["assignments"][number] & PinSeat>[]
  >;
  marks: Record<string, SlotMark>;
};

/** First complete board, or undefined. */
export function firstCompleteBoard<T extends { unfilled: string[] }>(
  boards: readonly T[],
): T | undefined {
  return boards.find((board) => board.unfilled.length === 0);
}

export function buildEndgameBoard<TBoard extends PinBoard>(
  solver: EndgameSolver<TBoard>,
  requestedPins: SlotPins,
): EndgameBoardView<TBoard> {
  const best = solver.solve({});
  const empty: EndgameBoardView<TBoard> = {
    best,
    current: best,
    pins: {},
    alternatives: {},
    marks: slotMarks(best, best, {}, solver.slots),
  };
  if (!best) return empty;

  const maxMissing = boardMissingCount(best);
  let pins = requestedPins;
  let current = hasPins(pins) ? solver.solve(pins) : best;
  if (
    !current ||
    !isOfferableBoard(current, maxMissing, best.unfilled.length)
  ) {
    pins = {};
    current = best;
  }

  const alternatives: EndgameBoardView<TBoard>["alternatives"] = {};
  for (const slot of solver.slots) {
    const blocked = new Set(
      current.assignments
        .filter((seat) => seat.slot !== slot && pins[seat.slot] != null)
        .flatMap((seat) => seat.team.members ?? []),
    );
    alternatives[slot] = slotAlternatives({
      slot,
      slots: solver.slots,
      pins,
      current,
      candidates: solver.candidates(slot, maxMissing, blocked),
      solve: (next) => solver.offerSolve(next, maxMissing),
      maxMissing,
    });
  }

  return {
    best,
    current,
    pins,
    alternatives,
    marks: slotMarks(best, current, pins, solver.slots),
  };
}
