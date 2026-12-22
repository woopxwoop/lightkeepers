import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import { findFullBoard } from "./full-board.ts";

type Team = { members: string[]; values: (number | null)[] };
const SLOTS = ["0", "1", "2"];
const valueOf = (team: Team, slot: string) => team.values[Number(slot)];
const ranks: Record<string, (values: number[]) => number> = {
  sum: (values) => values.reduce((total, value) => total + value, 0),
  "weakest seat first": (values) =>
    0.6 * Math.min(...values) +
    (0.4 * values.reduce((total, value) => total + value, 0)) / values.length,
};

describe("findFullBoard", () => {
  for (const [name, rank] of Object.entries(ranks)) {
    it(`matches the best of every seating (${name})`, () => {
      for (let seed = 1; seed <= 150; seed++) {
        const rng = prng(seed);
        // The best teams share a character, so the search has to go far down
        // the list: past 32 options, into a second word of bits.
        const others = 3 + rng.int(4);
        const teams = Array.from({ length: 3 + rng.int(60) }, (): Team => {
          const carry = Math.floor(rng.next() ** 3 * 4);
          return {
            members: [`c${carry}`, `d${rng.int(others)}`],
            values: SLOTS.map(() =>
              rng.next() < 0.1 ? null : rng.int(100) - 100 * carry,
            ),
          };
        });

        let best = -Infinity;
        for (const a of teams) {
          for (const b of teams) {
            if (a.members.some((m) => b.members.includes(m))) continue;
            for (const c of teams) {
              const members = [a, b, c].flatMap((team) => team.members);
              if (new Set(members).size < 6) continue;
              const values = [a.values[0], b.values[1], c.values[2]];
              if (values.some((value) => value === null)) continue;
              best = Math.max(best, rank(values as number[]));
            }
          }
        }

        const board = findFullBoard(teams, SLOTS, [], valueOf, rank);
        const found = board
          ? rank(board.map((seat) => valueOf(seat.team, seat.slot)!))
          : -Infinity;
        assert.ok(
          found === best || Math.abs(found - best) < 1e-9,
          `seed ${seed}: ${found} vs ${best}`,
        );
      }
    });
  }
});
