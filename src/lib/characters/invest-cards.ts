/**
 * Builds tab "What to invest in": talents, level, constellations and
 * signature weapons as separate cards. Each card is ranked and scaled on its
 * own — the cards measure different steps (talent 1 → 9, level 80 → 90, one
 * constellation), so their numbers are never compared with each other.
 */
import {
  primaryUpgradePct,
  type TalentCrown,
  type UpgradeTier,
} from "#lib/investment/upgrade-priority.js";

export type InvestKind = "talent" | "level" | "constellation" | "signature";

/** How strongly a row reads as a gain: only real gains look positive. */
export type InvestTone = "strong" | "mild" | "flat";

export type InvestInput = {
  key: string;
  name: string;
  priority?: UpgradeTier;
  priorityLabel?: string;
  /** What the gain measures, when it is not the card's usual step. */
  step?: string;
  /** Measured rows only. */
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  teams?: number;
};

export type InvestRow<T extends InvestInput = InvestInput> = T & {
  /** Headline % gain, or null for guide rows with no simulation behind them. */
  gain: number | null;
  /** Bar width 0–100, relative to the card's largest gain. */
  bar: number;
  tone: InvestTone;
};

export function investTone(tier: UpgradeTier | undefined): InvestTone {
  if (tier === "exceptional" || tier === "high" || tier === "solid") {
    return "strong";
  }
  if (tier === "modest") return "mild";
  return "flat";
}

/**
 * One-word tier names for the cards. The ladders' long labels ("Largely
 * inconsequential", "Essential to level to 90") stay in the hover tip.
 */
export const INVEST_TIER_SHORT: Record<UpgradeTier, string> = {
  exceptional: "Essential",
  high: "Major",
  solid: "Solid",
  modest: "Modest",
  negligible: "Negligible",
};

/** The step a card's numbers measure, unless the row has its own. */
const INVEST_STEP: Record<InvestKind, string> = {
  talent: "Talent level 1 → 9",
  level: "Level 80 → 90",
  constellation: "One constellation step",
  signature: "Signature weapon vs. free options",
};

/** Adds gain, bar and tone; any extra fields on the inputs carry through. */
export function investRows<T extends InvestInput>(
  inputs: readonly T[],
): InvestRow<T>[] {
  const withGain = inputs.map((row) => ({
    ...row,
    gain:
      row.mean != null && row.median != null
        ? primaryUpgradePct(row.mean, row.median)
        : null,
  }));
  const top = Math.max(0, ...withGain.map((r) => Math.abs(r.gain ?? 0)));
  return withGain.map((row) => ({
    ...row,
    bar:
      row.gain == null || top === 0
        ? 0
        : Math.max(2, (Math.abs(row.gain) / top) * 100),
    tone: investTone(row.priority),
  }));
}

export function formatGain(pct: number): string {
  const v = pct.toFixed(1).replace("-", "−");
  return pct > 0 ? `+${v}%` : `${v}%`;
}

/** A row's hover tip, here and in the companion app: the step, then its range. */
export function investTip(
  kind: InvestKind,
  row: Pick<InvestRow, "gain" | "min" | "max" | "teams" | "step">,
): string[] {
  const { gain, min, max, teams, step = INVEST_STEP[kind] } = row;
  if (gain == null || min == null || max == null) {
    return [step, "From the build guide, not simulated."];
  }
  if (kind === "constellation") {
    if (teams === 1) return [step, `${formatGain(gain)} DPS in 1 team`];
    const low = formatGain(min);
    const high = formatGain(max);
    const range = low === high ? low : `${low} to ${high}`;
    return [step, `${range} DPS${teams ? ` across ${teams} teams` : ""}`];
  }
  const across = teams
    ? ` across ${teams} ${teams === 1 ? "team" : "teams"}`
    : "";
  return [step, `${formatGain(min)} to ${formatGain(max)} DPS${across}`];
}

const CROWN_NEED_LABEL = {
  required: "Crown",
  optional: "Optional crown",
  none: "Low-impact crown",
} as const;

/** Words for the crown marker, whose visible part is an icon and maybe a number. */
export function crownGainLabel(
  crown: Pick<TalentCrown, "gain" | "need">,
  count = 1,
): string {
  const gain = `${formatGain(crown.gain)} DPS`;
  if (count > 1) return `${count} crowns, best ${gain}`;
  return `${CROWN_NEED_LABEL[crown.need ?? "none"]}, ${gain}`;
}
