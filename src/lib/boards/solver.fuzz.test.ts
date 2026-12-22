/**
 * The board solvers against an exhaustive search, on random small team pools.
 *
 * Each solver takes shortcuts, so its board need not have the best score. But:
 *
 * - whenever a full board exists, it returns a full board;
 * - no board repeats a character, seats a team where it can't sit, or
 *   moves a pin.
 *
 * The oracle (`fullBoardExists`) tries every seating and shares no code with
 * the solvers.
 *
 * Replay: `FUZZ_SEED=<seed> pnpm exec tsx --test src/lib/boards/solver.fuzz.test.ts`.
 * Tuning: `FUZZ_COUNT=1 FUZZ_RUNS=2000 ...` runs every seed and prints how many
 * fail. Break the solver on purpose and check that the default run catches it.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StygianCheapClearRow } from "../definitions.ts";
import { prng } from "../testing/prng.ts";
import {
  solveAbyss,
  solveStygian,
  solveStygianCheapClears,
  solveStygianHybrid,
  type SlotPins,
} from "./solver.ts";

const RUNS = Number(process.env.FUZZ_RUNS ?? 1000);
const SEEDS = process.env.FUZZ_SEED
  ? [Number(process.env.FUZZ_SEED)]
  : Array.from({ length: RUNS }, (_, i) => i + 1);

const FIELD = {
  top: "field_1_rate",
  middle: "field_3_rate",
  bottom: "field_2_rate",
} as const;
type Slot = keyof typeof FIELD;
const ENEMIES: Record<Slot, number> = { top: 1, middle: 2, bottom: 3 };

type Team = Omit<StygianCheapClearRow, "team_key" | "members"> & {
  team_key: string;
  members: string[];
};
type Case = { teams: Team[]; pins: SlotPins | undefined };
type Board = {
  assignments: { team: unknown; slot: string }[];
  unfilled: string[];
};

/** Few characters and uneven slots, so teams compete and some pools have no board. */
function randomCase(seed: number, slots: readonly Slot[]): Case {
  const rng = prng(seed);
  const characters = slots.length * 4 + rng.int(8);
  // Past 20 teams, the solver no longer tries every team as its first pick.
  const count = 4 + rng.int(24);
  const teams = Array.from({ length: count }, (_, i): Team => {
    const members = new Set<string>();
    while (members.size < 4) {
      members.add(`c${Math.floor(rng.next() ** 1.5 * characters)}`);
    }
    const weights = slots.map(() => rng.next() ** 2 + 0.01);
    const total = weights.reduce((sum, w) => sum + w, 0);
    const rate = (slot: Slot) => {
      const at = slots.indexOf(slot);
      return at < 0 ? 0 : (100 * weights[at]) / total;
    };
    return {
      team_key: `t${i}`,
      members: [...members],
      members_names: [...members],
      usage_rate: 0.2 + 60 * rng.next() ** 3,
      usage_total: 1,
      avg_usage_rate: 1,
      field_1_rate: rate("top"),
      field_2_rate: rate("bottom"),
      field_3_rate: rate("middle"),
      has_total: 1,
      version_number: 1,
      enemy_id: 0,
      min_cost: 0,
      frontier: [],
    };
  });
  const pins =
    rng.next() < 0.3
      ? { [slots[rng.int(slots.length)]]: teams[rng.int(count)].team_key }
      : undefined;
  return { teams, pins };
}

/**
 * A random clear time per team and boss. Some pairs have no clear, and some
 * only one that costs more than the limit of 0.
 */
function clearRows(seed: number, teams: Team[]): StygianCheapClearRow[] {
  const rng = prng(seed + 1_000_000);
  return teams.flatMap((team) =>
    Object.values(ENEMIES).flatMap((enemy_id) => {
      const kind = rng.next();
      const point = { c: kind < 0.3 ? 1 : 0, t: 30 + rng.int(200) };
      return kind < 0.15 ? [] : [{ ...team, enemy_id, frontier: [point] }];
    }),
  );
}

type CanSeat = (team: Team, slot: Slot) => boolean;

const viable: CanSeat = (team, slot) => (team[FIELD[slot]] ?? 0) >= 10;

/** Viable, and with a clear of that boss within the cost limit. */
function cleared(seed: number, teams: Team[]): CanSeat {
  const affordable = new Set(
    clearRows(seed, teams)
      .filter((row) => (row.frontier as { c: number }[])[0].c === 0)
      .map((row) => `${row.team_key}|${row.enemy_id}`),
  );
  return (team, slot) =>
    viable(team, slot) && affordable.has(`${team.team_key}|${ENEMIES[slot]}`);
}

function fullBoardExists(
  { teams, pins }: Case,
  slots: readonly Slot[],
  canSeat: CanSeat,
) {
  const seat = (at: number, used: string[]): boolean => {
    if (at === slots.length) return true;
    const slot = slots[at];
    return teams.some(
      (team) =>
        (pins?.[slot] ?? team.team_key) === team.team_key &&
        canSeat(team, slot) &&
        !team.members.some((member) => used.includes(member)) &&
        seat(at + 1, [...used, ...team.members]),
    );
  };
  return seat(0, []);
}

function broken(
  boards: Board[],
  input: Case,
  slots: readonly Slot[],
  canSeat: CanSeat,
): string | null {
  for (const { assignments, unfilled } of boards) {
    const seats = assignments as { team: Team; slot: Slot }[];
    const members = seats.flatMap((seat) => seat.team.members);
    if (new Set(members).size !== members.length) return "repeats a character";
    if (seats.some((seat) => !canSeat(seat.team, seat.slot))) {
      return "seats a team where it can't sit";
    }
    const accounted = [...seats.map((seat) => seat.slot), ...unfilled];
    if (accounted.sort().join() !== [...slots].sort().join()) {
      return "loses track of a slot";
    }
    for (const [slot, key] of Object.entries(input.pins ?? {})) {
      if (!seats.some((s) => s.slot === slot && s.team.team_key === key)) {
        return `moves the pin in ${slot}`;
      }
    }
  }
  const full = boards.length > 0 && boards[0].unfilled.length === 0;
  if (!full && fullBoardExists(input, slots, canSeat))
    return "misses a full board";
  return null;
}

const STYGIAN: readonly Slot[] = ["top", "middle", "bottom"];
const solvers: {
  name: string;
  slots: readonly Slot[];
  solve: (input: Case, seed: number) => Board[];
  /** Where a team may sit, when that is more than `viable`. */
  canSeat?: (seed: number, teams: Team[]) => CanSeat;
}[] = [
  {
    name: "solveAbyss",
    slots: ["top", "bottom"],
    solve: ({ teams, pins }) => solveAbyss(teams, 3, pins),
  },
  {
    name: "solveStygian",
    slots: STYGIAN,
    solve: ({ teams, pins }) => solveStygian(teams, 3, pins),
  },
  {
    name: "solveStygianHybrid",
    slots: STYGIAN,
    solve: ({ teams, pins }, seed) => {
      const rng = prng(seed + 2_000_000);
      const cleared = teams.flatMap((team) =>
        Object.values(ENEMIES)
          .filter(() => rng.next() < 0.3)
          .map((enemy) => `${team.team_key}|${enemy}`),
      );
      const owned = new Set(teams.flatMap((team) => team.members));
      return solveStygianHybrid(
        teams,
        teams,
        owned,
        ENEMIES,
        new Set(cleared),
        3,
        pins,
        true,
      );
    },
  },
  {
    name: "solveStygianCheapClears",
    slots: STYGIAN,
    canSeat: cleared,
    solve: ({ teams, pins }, seed) =>
      solveStygianCheapClears(
        clearRows(seed, teams),
        ENEMIES,
        3,
        undefined,
        false,
        0,
        pins,
      ),
  },
];

describe("board solvers against an exhaustive search", () => {
  for (const { name, slots, solve, canSeat } of solvers) {
    it(`${name} keeps the rules and finds a full board if one exists`, () => {
      let failures = 0;
      let full = 0;
      for (const seed of SEEDS) {
        const input = randomCase(seed, slots);
        const allowed = canSeat?.(seed, input.teams) ?? viable;
        const problem = broken(solve(input, seed), input, slots, allowed);
        if (process.env.FUZZ_COUNT) {
          if (problem) failures++;
          if (fullBoardExists(input, slots, allowed)) full++;
        } else if (problem) {
          assert.fail(`seed ${seed}: ${name} ${problem}`);
        }
      }
      if (process.env.FUZZ_COUNT) {
        console.log(
          `${name}: ${failures} of ${SEEDS.length} seeds fail (${full} have a full board)`,
        );
      }
    });
  }
});
