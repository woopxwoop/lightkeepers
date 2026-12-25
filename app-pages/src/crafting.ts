import type { Group } from "./live.ts";

/** One rank of a material. `needed` is 0 for one the goals don't use. */
export type Rank = { id: string; held: number; needed: number };
/** Ranks of one material, lowest first. 3 of one craft into 1 of the next. */
export type Chain = Rank[];

const RATIO = 3;

/**
 * How many of each rank there are after crafting only what is spare: never from
 * what a goal needs at that rank, and never more than the ranks above need.
 */
export function craftSpares(chain: Chain): number[] {
  const last = chain.length - 1;
  /** The most of each rank that the spares below it can make. */
  const most = chain.map(() => 0);
  for (let i = 0; i < last; i++) {
    const { held, needed } = chain[i]!;
    most[i + 1] = Math.floor(Math.max(0, held + most[i]! - needed) / RATIO);
  }
  const counts = chain.map(({ held }) => held);
  for (let i = last; i > 0; i--) {
    const made = Math.min(most[i]!, Math.max(0, chain[i]!.needed - counts[i]!));
    counts[i]! += made;
    // Below zero until the next turn crafts what this one took.
    counts[i - 1]! -= made * RATIO;
  }
  return counts;
}

/** The groups with the counts crafting would leave. */
export function crafted(groups: Group[], chains: Chain[]): Group[] {
  const after = new Map(
    chains.flatMap((chain) => {
      const counts = craftSpares(chain);
      return chain.map(({ id }, i) => [id, counts[i]!] as const);
    }),
  );
  return groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({ ...row, held: after.get(row.id) ?? row.held })),
  }));
}
