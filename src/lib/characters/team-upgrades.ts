/**
 * "Upgrades in this team": the simulated pull upgrades for one team, measured
 * against that team's own baseline. Only setups of the same team are
 * compared — DPS between different teams isn't.
 */
import type { InvestmentSim, InvestmentTeam } from "#lib/types/investment.js";

/** One change from the baseline: a constellation, or a different weapon. */
export type UpgradeStep =
  | { kind: "cons"; character: string; cons: number }
  | { kind: "weapon"; character: string; weapon: string; refinement: number };

export type TeamUpgrade = {
  /** The sim's unique state key (labels can repeat). */
  id: string;
  label: string;
  /** What changed vs. the baseline, drawn as portraits / weapon icons. */
  steps: UpgradeStep[];
  cost: number;
  dps: number;
  /** % DPS over the team's baseline. */
  gain: number;
  /** Whether this upgrade changes only the featured character (constellation or weapon). */
  hers: boolean;
};

export type TeamUpgradeTier = { cost: number; rows: TeamUpgrade[] };

export type TeamUpgrades = {
  baseline: InvestmentSim;
  tiers: TeamUpgradeTier[];
};

function sameMembers(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((k) => set.has(k));
}

export function findTeam(
  teams: readonly InvestmentTeam[],
  members: readonly string[],
): InvestmentTeam | null {
  return teams.find((t) => sameMembers(t.characters, members)) ?? null;
}

/** One changed character in an upgrade: new constellation and/or weapon. */
export type CharacterChange = {
  character: string;
  cons: number | null;
  weapon: { key: string; refinement: number } | null;
};

/** Steps grouped per character, in first-seen order, for one chip each. */
export function changesByCharacter(steps: readonly UpgradeStep[]): CharacterChange[] {
  const out = new Map<string, CharacterChange>();
  for (const st of steps) {
    const c = out.get(st.character) ?? { character: st.character, cons: null, weapon: null };
    if (st.kind === "cons") c.cons = st.cons;
    else c.weapon = { key: st.weapon, refinement: st.refinement };
    out.set(st.character, c);
  }
  return [...out.values()];
}

export function upgradeSteps(
  baseline: InvestmentSim,
  sim: InvestmentSim,
): UpgradeStep[] {
  const steps: UpgradeStep[] = [];
  for (const c of sim.characters) {
    const before = baseline.characters.find((b) => b.key === c.key);
    if (c.cons > (before?.cons ?? 0)) {
      steps.push({ kind: "cons", character: c.key, cons: c.cons });
    }
    if (before && c.weapon.key !== before.weapon.key) {
      steps.push({
        kind: "weapon",
        character: c.key,
        weapon: c.weapon.key,
        refinement: c.weapon.refinement,
      });
    }
  }
  return steps;
}

/** Every character other than `goodKey` is exactly as in `base`, and hers never drops. */
function teammatesUnchanged(
  row: InvestmentSim,
  base: InvestmentSim,
  goodKey: string,
): boolean {
  if (row.characters.length !== base.characters.length) return false;
  return base.characters.every((b) => {
    if (b.key === goodKey) {
      // Her own constellation may only go up: dropping one for a weapon
      // is a trade, not an upgrade.
      const own = row.characters.find((x) => x.key === goodKey);
      return !!own && own.cons >= b.cons;
    }
    const c = row.characters.find((x) => x.key === b.key);
    return (
      !!c &&
      c.cons === b.cons &&
      c.weapon.key === b.weapon.key &&
      c.weapon.refinement === b.weapon.refinement
    );
  });
}

function sameExceptWeapons(row: InvestmentSim, base: InvestmentSim): boolean {
  if (row.characters.length !== base.characters.length) return false;
  return base.characters.every((b) => {
    const c = row.characters.find((x) => x.key === b.key);
    return (
      !!c &&
      c.cons === b.cons &&
      c.level === b.level &&
      c.talents?.auto === b.talents?.auto &&
      c.talents?.skill === b.talents?.skill &&
      c.talents?.burst === b.talents?.burst
    );
  });
}

/**
 * The row pull upgrades are measured from, as the pipeline does
 * (`ladder_reference` in scripts/gcsim/lib/ladder.py). Usually the baseline.
 * Teams with a ladder floor keep their pull sims on battle-pass / limited 4★
 * weapons while the baseline sits on cheaper ones; their floor is the
 * same-cost pull row where everyone keeps baseline constellations, talents
 * and level, differing only in those weapons.
 */
export function ladderReference(
  results: readonly InvestmentSim[],
): InvestmentSim | null {
  const baseline =
    results
      .filter((r) => r.kind === "baseline")
      .sort((a, b) => a.cost - b.cost)[0] ?? null;
  if (!baseline) return null;
  const floor = results.find(
    (r) =>
      r.kind === "vertical" &&
      r.cost === baseline.cost &&
      r.dps > 0 &&
      sameExceptWeapons(r, baseline),
  );
  return floor ?? baseline;
}

export function teamUpgrades(
  team: InvestmentTeam,
  goodKey: string,
  { perCost = 3, maxTiers = 3 } = {},
): TeamUpgrades | null {
  const baseline = ladderReference(team.results);
  if (!baseline || !(baseline.dps > 0)) return null;

  const byCost = new Map<number, TeamUpgrade[]>();
  for (const sim of team.results) {
    if (sim.kind !== "vertical" || sim.cost <= baseline.cost) continue;
    const row: TeamUpgrade = {
      id: sim.state_key,
      label: sim.label,
      steps: upgradeSteps(baseline, sim),
      cost: sim.cost,
      dps: sim.dps,
      gain: (sim.dps / baseline.dps - 1) * 100,
      // A teammate below or beside the starting setup (e.g. a lower
      // constellation) makes this a different team, not her upgrade.
      hers: teammatesUnchanged(sim, baseline, goodKey),
    };
    const list = byCost.get(sim.cost) ?? [];
    list.push(row);
    byCost.set(sim.cost, list);
  }

  const all = [...byCost.values()].flat();
  for (const row of all) {
    row.hers =
      row.hers &&
      row.steps.length > 0 &&
      row.steps.every((st) => st.character === goodKey);
  }

  // Only upgrades from the baseline to the featured character alone: a sim
  // that changes any teammate at all (constellation or weapon, even a free
  // one) isn't a clean measure of her upgrade.
  const tiers = [...byCost.entries()]
    .sort(([a], [b]) => a - b)
    .map(([cost, rows]) => ({
      cost,
      rows: rows
        .filter((r) => r.hers)
        .sort((a, b) => b.dps - a.dps)
        .slice(0, perCost),
    }))
    .filter((t) => t.rows.length > 0)
    .slice(0, maxTiers);
  return tiers.length ? { baseline, tiers } : null;
}
