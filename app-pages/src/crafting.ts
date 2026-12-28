import { craftSpares, type Chain } from "#lib/planner/crafting.js";
import type { Group } from "./live.ts";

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
