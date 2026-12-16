/**
 * Abyss endgame solver for the shared board (ADR-0014): the existing
 * owned-then-fallback solve, with pins.
 */

import type { AbyssTeam } from "#lib/definitions.js";
import {
  fullyOwnedTeams,
  slotCandidates,
  solveAbyss,
  solveAbyssWithFallback,
  type AbyssAssignment,
  type Solution,
} from "#lib/boards/solver.js";
import {
  ENDGAME_MODES,
  firstCompleteBoard,
  type EndgameSolver,
} from "#lib/boards/endgame-board.js";

export type AbyssBoardSolution = Solution<AbyssAssignment>;

export function abyssEndgameSolver(input: {
  ownedTeams: AbyssTeam[];
  allTeams: AbyssTeam[];
  ownedNames: Set<string>;
}): EndgameSolver<AbyssBoardSolution> {
  const { ownedTeams, allTeams, ownedNames } = input;
  const ownedPool = fullyOwnedTeams(ownedTeams, ownedNames);
  const solve = (pins: Record<string, string | undefined>) =>
    firstCompleteBoard(
      solveAbyssWithFallback(ownedTeams, allTeams, ownedNames, 1, pins),
    );
  return {
    slots: ENDGAME_MODES.abyss.slots,
    solve,
    offerSolve: (pins, maxMissing) =>
      maxMissing === 0
        ? firstCompleteBoard(solveAbyss(ownedPool, 1, pins))
        : solve(pins),
    candidates: (slot, maxMissing, blocked) =>
      slotCandidates(maxMissing === 0 ? ownedPool : allTeams, slot, blocked),
  };
}
