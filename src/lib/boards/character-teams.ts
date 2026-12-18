import type { AbyssTeam, StygianTeam, Character } from "#lib/definitions.js";
import { baselineSim } from "#lib/investment/investment-teams.js";
import type { InvestmentSim, InvestmentTeam } from "#lib/types/investment.js";

/** Character-page team lists (meta + simulated). */
export const TOP_TEAMS_LIMIT = 6;

/** What the simulated ranking compares teams at: their baseline, or one cost. */
export type SimBasis = "baseline" | "3" | "4" | "5" | "6";

/** Offered costs. Below 3 and above 6 most characters have nothing to compare. */
const SIM_COSTS = ["3", "4", "5", "6"] as const;

export const DEFAULT_SIM_BASIS: SimBasis = "4";

/**
 * Builds ranked against each other: constellations and weapons at standard
 * talents and levels. Raised-talent and weapon-level sims would put a team
 * ahead of others that were not given the same.
 */
const COMPARABLE_KINDS: ReadonlySet<InvestmentSim["kind"]> = new Set([
  "baseline",
  "f2p",
  "vertical",
]);

/**
 * Fewest clears a team needs before its average usage counts. Average usage
 * is a mean of per-boss rates, so one clear on a lightly used boss can rank
 * a team that almost nobody runs above the real meta (seen: 1 clear → 10%).
 */
export const MIN_TEAM_CLEARS = 10;

/**
 * The usage figure a team is ranked and labelled by. Stygian rows carry
 * `avg_usage_rate` (mean across bosses); Abyss rows have only `usage_rate`.
 */
export function teamRankUsage(team: AbyssTeam | StygianTeam): number {
  return "avg_usage_rate" in team
    ? (team.avg_usage_rate ?? 0)
    : (team.usage_rate ?? 0);
}

/**
 * Top full teams from a meta board that include `nameId`, ranked by
 * `teamRankUsage` (Stygian: average usage, with at least `MIN_TEAM_CLEARS`
 * clears; Abyss: usage rate).
 */
export function topTeamsForCharacter<T extends AbyssTeam | StygianTeam>(
  teams: T[],
  nameId: string,
  limit = TOP_TEAMS_LIMIT,
): T[] {
  return teams
    .filter((t) => {
      const members = t.members ?? [];
      if (members.length !== 4 || !members.includes(nameId)) return false;
      return (
        !("avg_usage_rate" in t) || (t.usage_total ?? 0) >= MIN_TEAM_CLEARS
      );
    })
    .sort((a, b) => teamRankUsage(b) - teamRankUsage(a))
    .slice(0, limit);
}

/** Best comparable sim at an exact investment cost, or null. */
export function bestSimAtCost(
  team: InvestmentTeam,
  cost: number,
): InvestmentSim | null {
  let best: InvestmentSim | null = null;
  for (const sim of team.results) {
    if (sim.cost !== cost || !COMPARABLE_KINDS.has(sim.kind)) continue;
    if (!best || sim.dps > best.dps) best = sim;
  }
  return best;
}

function simForBasis(
  team: InvestmentTeam,
  basis: SimBasis,
): InvestmentSim | null {
  return basis === "baseline"
    ? baselineSim(team)
    : bestSimAtCost(team, Number(basis));
}

/** Baseline, then each offered cost at least one of these teams has a sim at. */
export function simBasesForCharacter(
  teams: InvestmentTeam[],
  goodKey: string,
): SimBasis[] {
  const own = teams.filter((team) => team.characters.includes(goodKey));
  return [
    "baseline",
    ...SIM_COSTS.filter((cost) => own.some((team) => simForBasis(team, cost))),
  ];
}

export type RankedSimTeam = {
  team: InvestmentTeam;
  sim: InvestmentSim;
  dps: number;
};

/**
 * Teams featuring `goodKey`, ranked by DPS at their baseline or by best DPS
 * at one investment cost.
 */
export function topSimTeamsForCharacter(
  teams: InvestmentTeam[],
  goodKey: string,
  basis: SimBasis = DEFAULT_SIM_BASIS,
  limit = TOP_TEAMS_LIMIT,
): RankedSimTeam[] {
  const ranked: RankedSimTeam[] = [];
  for (const team of teams) {
    if (!team.characters.includes(goodKey)) continue;
    const sim = simForBasis(team, basis);
    if (!sim) continue;
    ranked.push({ team, sim, dps: sim.dps });
  }
  ranked.sort((a, b) => b.dps - a.dps);
  return ranked.slice(0, limit);
}

export type HandBuild = {
  cons: number;
  weaponRefinement: number;
  weaponKey: string;
};

/** Resolve name_ids to catalog characters for TeamCardHand. */
export function handCharactersFromMembers<T>(
  members: string[],
  mapping: Map<string, T>,
): (T | undefined)[] {
  return members.map((id) => mapping.get(id));
}

/** name_ids to dim for unowned roster members (name_id set). */
export function dimmedKeysFromMembers(
  members: string[],
  ownedNameIds: ReadonlySet<string>,
): Set<string> {
  return new Set(members.filter((id) => !ownedNameIds.has(id)));
}

/** Resolve GOOD keys to catalog characters for TeamCardHand. */
export function handCharactersFromGoodKeys<T extends Character>(
  keys: string[],
  goodKeyMap: Map<string, T>,
): (T | undefined)[] {
  return keys.map((key) => goodKeyMap.get(key));
}

/** Per-slot build chips for a sim (null when the key is missing). */
export function handBuilds(
  team: InvestmentTeam,
  sim: InvestmentSim | null,
): (HandBuild | null)[] {
  return team.characters.map((key) => {
    const build = sim?.characters.find((c) => c.key === key);
    if (!build) return null;
    return {
      cons: build.cons,
      weaponRefinement: build.weapon.refinement,
      weaponKey: build.weapon.key,
    };
  });
}

/** name_ids to dim for unowned GOOD-key roster members. */
export function dimmedKeysFromGoodKeys<
  T extends { name_id?: string | null; name?: string | null },
>(
  keys: string[],
  ownedKeys: ReadonlySet<string>,
  goodKeyMap: Map<string, T>,
): Set<string> {
  return new Set(
    keys
      .filter((key) => !ownedKeys.has(key))
      .flatMap((key) => {
        const char = goodKeyMap.get(key);
        const id = char?.name_id ?? char?.name;
        return id ? [id] : [];
      }),
  );
}
