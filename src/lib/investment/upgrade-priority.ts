/**
 * Qualitative upgrade tiers from a % DPS impact
 * (gain for cons/sig, drop for talent/level).
 *
 * Call sites pass {@link primaryUpgradePct}(mean, median) so a skewed high
 * mean still surfaces when the median alone would understate the upgrade.
 *
 * Measured talent / cons / sig / artifact rows prefer merge-stamped
 * {@link ImportanceImpactTier} from CDN JSON; these ladders remain the
 * fallback when `tier` is missing (stale payload, guide rows, level-90).
 *
 * Each Builds section passes its own ordered threshold ladder, so both the
 * number of bands and their labels remain section-specific.
 */

import type {
  CharacterIndex,
  ImpactTierScale,
  ImportanceImpactTier,
  TalentSlot,
} from "#lib/types/investment.js";

export type UpgradeTier = ImportanceImpactTier;

export interface UpgradeImpactBand {
  /** Inclusive lower bound for this band. */
  minPct: number;
  tier: UpgradeTier;
  label: string;
}

export interface UpgradeImpact {
  tier: UpgradeTier;
  label: string;
}

export type UpgradeImpactLadder = readonly UpgradeImpactBand[];

/** Default labels for merge-stamped impact tiers (3–5 bands). */
export const MERGED_IMPACT_LABELS: Record<ImportanceImpactTier, string> = {
  exceptional: "Exceptional impact",
  high: "High impact",
  solid: "Solid impact",
  modest: "Modest impact",
  negligible: "Negligible impact",
};

export const TALENT_UPGRADE: UpgradeImpactLadder = [
  { minPct: 10, tier: "exceptional", label: "Essential to upgrade" },
  { minPct: 7.5, tier: "high", label: "Highly recommended" },
  { minPct: 5, tier: "solid", label: "Recommended" },
  { minPct: 2.5, tier: "modest", label: "Minor impact" },
  { minPct: 0, tier: "negligible", label: "Largely inconsequential" },
];

export const CONSTELLATION_UPGRADE: UpgradeImpactLadder = [
  { minPct: 20, tier: "exceptional", label: "Exceptional impact" },
  { minPct: 15, tier: "high", label: "High impact" },
  { minPct: 10, tier: "solid", label: "Solid impact" },
  { minPct: 5, tier: "modest", label: "Modest impact" },
  { minPct: 0, tier: "negligible", label: "Negligible impact" },
];

/** Same ladder today; separate name so signature tuning can diverge. @alias */
export const SIGNATURE_UPGRADE: UpgradeImpactLadder = CONSTELLATION_UPGRADE;

/** Talent 9 → 10 gains, for payloads without merge-stamped crown tiers. */
export const CROWN_UPGRADE: UpgradeImpactLadder = [
  { minPct: 4, tier: "exceptional", label: "Exceptional impact" },
  { minPct: 2.4, tier: "high", label: "High impact" },
  { minPct: 1.2, tier: "solid", label: "Solid impact" },
  { minPct: 0.4, tier: "modest", label: "Modest impact" },
  { minPct: 0, tier: "negligible", label: "Negligible impact" },
];

export const LEVEL_UPGRADE: UpgradeImpactLadder = [
  { minPct: 8, tier: "exceptional", label: "Essential to level to 90" },
  { minPct: 6, tier: "high", label: "Highly recommended" },
  { minPct: 4, tier: "solid", label: "Recommended" },
  { minPct: 2, tier: "modest", label: "Minor impact" },
  { minPct: 0, tier: "negligible", label: "Largely inconsequential" },
];

/**
 * Stronger mean/median impact by absolute magnitude. Impact samples may be
 * signed, so preserve the selected value's sign for display.
 */
export function primaryUpgradePct(mean: number, median: number): number {
  return Math.abs(mean) >= Math.abs(median) ? mean : median;
}

/**
 * The named band for a tier, so unmeasured rows can borrow a ladder's own
 * wording instead of restating a label the ladder already owns.
 */
export function impactForTier(
  ladder: UpgradeImpactLadder,
  tier: UpgradeTier,
): UpgradeImpact {
  const band = ladder.find((b) => b.tier === tier);
  if (!band) {
    throw new Error(`Upgrade impact ladder has no ${tier} band`);
  }
  return { tier: band.tier, label: band.label };
}

/** Classify |pct| with the first matching band in a descending threshold ladder. */
export function classifyUpgradeImpact(
  pct: number,
  ladder: UpgradeImpactLadder,
): UpgradeImpact {
  if (!Number.isFinite(pct)) {
    return { tier: "negligible", label: "Data unavailable" };
  }

  const abs = Math.abs(pct);
  const band = ladder.find(({ minPct }) => abs >= minPct);
  if (!band) {
    throw new Error("Upgrade impact ladder must include a zero-percent band");
  }
  return { tier: band.tier, label: band.label };
}

/**
 * Prefer merge-stamped CDN tiers (+ roster labels/floors); fall back to the
 * section ladder when the payload has no tier yet.
 */
export function resolveUpgradeImpact(
  stamped: ImportanceImpactTier | null | undefined,
  pct: number,
  ladder: UpgradeImpactLadder,
  scale?: ImpactTierScale | null,
): UpgradeImpact {
  if (stamped) {
    return {
      tier: stamped,
      label:
        scale?.labels?.[stamped] ?? MERGED_IMPACT_LABELS[stamped] ?? stamped,
    };
  }
  return classifyUpgradeImpact(pct, ladder);
}

/** Talent level a Crown of Insight unlocks. */
const CROWNED_TALENT_LEVEL = 10;

export interface TalentCrown extends UpgradeImpact {
  /** Measured % DPS gain from talent 9 → 10. */
  gain: number;
  /**
   * The one rule for crowns. `required` (high impact or better): suggested
   * targets go to 10. `optional` (solid): shown, but targets stop at 9 and
   * skipping it is never a gap. `null`: low impact. Builds still lists the
   * gain; Build Audit leaves it out.
   */
  need: "required" | "optional" | null;
}

const CROWN_NEED: Record<UpgradeTier, TalentCrown["need"]> = {
  exceptional: "required",
  high: "required",
  solid: "optional",
  modest: null,
  negligible: null,
};

/** What crowning one talent is worth, or null when no team has a sample. */
export function talentCrown(
  builds:
    | Pick<CharacterIndex, "talent_crown_importance" | "impact_tiers">
    | null
    | undefined,
  slot: TalentSlot,
): TalentCrown | null {
  const row = builds?.talent_crown_importance?.[slot];
  if (!row || !(row.teams > 0)) return null;
  const gain = primaryUpgradePct(row.mean_pct_gain, row.median_pct_gain);
  const impact = resolveUpgradeImpact(
    row.tier,
    gain,
    CROWN_UPGRADE,
    builds?.impact_tiers?.talent_crowns,
  );
  return { ...impact, gain, need: CROWN_NEED[impact.tier] };
}

/**
 * The crown a talent at `current` still benefits from: required or optional,
 * and null once the talent is crowned.
 */
export function openCrown(
  builds: Parameters<typeof talentCrown>[0],
  slot: TalentSlot,
  current: number,
): TalentCrown | null {
  if (current >= CROWNED_TALENT_LEVEL) return null;
  const crown = talentCrown(builds, slot);
  return crown?.need ? crown : null;
}
