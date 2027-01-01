/** Build Audit artifact checks for one owned character. */
import { artifactSetName } from "#lib/equipment/equipment-data.js";
import {
  guidedSets,
  guidedMains,
  avoidedStats,
  type ArtifactGuide,
  type GuideBuild,
  type Teammate,
} from "#lib/roster/artifact-guides.js";
import {
  computeRosterSheetStats,
  artifactMainValue,
  resolveWeaponStats,
} from "#lib/equipment/build-stats.js";
import {
  artifactsNegligible,
  fillHalves,
  mainStatOptions,
  recommendedSets,
  recommendedSubstatsFromBuilds,
} from "#lib/characters/character-builds.js";
import { buildSummary } from "#lib/characters/build-summary.js";
import {
  INVENTORY_ARTIFACT_SLOTS,
  type RosterBuildView,
} from "#lib/roster/roster-build-card.js";
import {
  critGear,
  type CritGear,
  holdsFavonius,
  MAIN_OK_MAX_RANK,
  MAIN_SLOTS,
  mainStatSlotOk,
  setAxisOk,
} from "#lib/roster/account-build-grade.js";
import type {
  InventoryArtifact,
  InventoryArtifactSlot,
} from "#lib/definitions.js";
import type {
  CharacterBuildExample,
  CharacterIndex,
} from "#lib/types/investment.js";

/** Average 5★ substat roll per GOOD key (mean of the four roll tiers). */
export const AVG_ROLL: Readonly<Record<string, number>> = {
  critRate_: 3.3,
  critDMG_: 6.6,
  enerRech_: 5.5,
  hp_: 5.0,
  atk_: 5.0,
  def_: 6.2,
  eleMas: 19.8,
  hp: 253.9,
  atk: 16.5,
  def: 19.7,
};

/** A character who wants HP% / ATK% / DEF% also gets use from the flat stat. */
const FLAT_OF: Readonly<Record<string, string>> = {
  hp_: "hp",
  atk_: "atk",
  def_: "def",
};

/** Flat stats: counted only through their % version, never recommended themselves. */
export const FLAT_STAT_KEYS: ReadonlySet<string> = new Set(
  Object.values(FLAT_OF),
);

/** 5★ +20 main-stat values used to read targets off build examples. */
const MAIN_VALUE: Readonly<Record<string, number>> = {
  enerRech_: 51.8,
};

/**
 * Head start before a piece counts as weak: sands, goblet and circlet must
 * match a main stat too, so they are harder to replace.
 */
export const SLOT_LENIENCY: Readonly<Record<InventoryArtifactSlot, number>> = {
  flower: 0,
  plume: 0,
  sands: 2,
  goblet: 2,
  circlet: 2,
};

export type ArtifactGrade = "poor" | "fair" | "good" | "great";
export type WorthFixing = "low" | "medium" | "high";

export type ArtifactCheck = {
  ok: boolean;
  /** Hover text with the numbers behind the check. */
  detail: string;
};

/** A percentage check against the sheet or artifacts alone. */
export type ArtifactStatCheck = ArtifactCheck & {
  have: number;
  target: number;
};

export type ArtifactPieceAudit = {
  slot: InventoryArtifactSlot;
  piece: InventoryArtifact | null;
  /** Relevant rolls on this piece. */
  rolls: number;
  /** Relevant rolls per substat key on this piece. */
  rollsByKey: Record<string, number>;
  weak: boolean;
};

export type ArtifactRollAudit = {
  relevantKeys: string[];
  rolls: number;
  /** Poor / Fair / Good / Great cut-offs for this character. */
  cutoffs: { fair: number; good: number; great: number };
  /** Relevant stats (each counts 1). */
  weights: Record<string, number>;
  /** Most relevant rolls this character could get across five pieces. */
  max: number;
  grade: ArtifactGrade;
  /** Rough DPS % a Great set would add (shortfall × artifact importance). */
  missingPct: number;
  worthFixing: WorthFixing;
  /** False for modest characters: graded, but rolls never flag them. */
  flaggable: boolean;
};

export type ArtifactAudit = {
  /** No sims: the guide alone decides, and rolls are never flagged. */
  guideOnly?: true;
  buildId?: string;
  buildName?: string;
  recommendations?: {
    approved: ReturnType<typeof guidedSets>["approved"];
    equipped: string[];
    mains: Record<(typeof MAIN_SLOTS)[number], string[]>;
  };
  mainsMild?: boolean;
  /** `fallback`: passes on a set the guide calls less recommended. */
  set: ArtifactCheck & { needs?: Teammate; fallback?: true };
  /** Main-stat problems by slot (only failing slots). */
  mains: Array<{ slot: (typeof MAIN_SLOTS)[number]; detail: string }>;
  er: ArtifactStatCheck | null;
  crit: ArtifactStatCheck | null;
  critGear: CritGear;
  /** Null without relevant substats. */
  rolls: ArtifactRollAudit | null;
  pieces: ArtifactPieceAudit[];
  weakPieces: number;
  needsAttention: boolean;
};

/** Fair / Good / Great as fractions of the character's maximum. */
export const CUTOFF_FRACTIONS = { fair: 0.55, good: 0.7, great: 0.8 } as const;

const round1 = (n: number) => Math.round(n * 10) / 10;

export function rollCutoffs(max: number): {
  fair: number;
  good: number;
  great: number;
} {
  return {
    fair: round1(max * CUTOFF_FRACTIONS.fair),
    good: round1(max * CUTOFF_FRACTIONS.good),
    great: round1(max * CUTOFF_FRACTIONS.great),
  };
}

/** Recommended main stat per slot; the guide's where sims have none. */
function slotMain(
  builds: CharacterIndex,
  slot: InventoryArtifactSlot,
  build?: GuideBuild,
): string | null {
  if (slot === "flower") return "hp";
  if (slot === "plume") return "atk";
  return builds.main_stats?.[slot]?.[0]?.key ?? build?.[slot][0] ?? null;
}

/**
 * Stats whose rolls count, each at 1: the recommended substats, including
 * recommended main stats the optimiser gave no rolls. (Weighting by the
 * optimiser's split was tried and dropped: the 15-roll cap shapes it.)
 */
export function substatWeights(builds: CharacterIndex): Record<string, number> {
  const weights: Record<string, number> = {};
  for (const r of recommendedSubstatsFromBuilds(builds)) {
    if (AVG_ROLL[r.key] === undefined) continue;
    weights[r.key] = 1;
    const flat = FLAT_OF[r.key];
    if (flat) weights[flat] = 1;
  }
  return weights;
}

/**
 * Most relevant rolls one piece can hold: its four best lines (never its own
 * main stat) at one roll each, plus all five upgrades on the best line.
 */
export function pieceMax(
  weights: Record<string, number>,
  main: string | null,
): number {
  const ws = Object.entries(weights)
    .filter(([k]) => k !== main)
    .map(([, w]) => w)
    .sort((a, b) => b - a)
    .slice(0, 4);
  if (ws.length === 0) return 0;
  return ws.reduce((a, b) => a + b, 0) + 5 * ws[0]!;
}

export function gradeForRolls(
  rolls: number,
  cutoffs: { fair: number; good: number; great: number },
): ArtifactGrade {
  if (rolls >= cutoffs.great) return "great";
  if (rolls >= cutoffs.good) return "good";
  if (rolls >= cutoffs.fair) return "fair";
  return "poor";
}

export function worthFixingLevel(missingPct: number): WorthFixing {
  if (missingPct >= 3) return "high";
  if (missingPct >= 1) return "medium";
  return "low";
}

/** Relevant rolls on one piece, total and per substat. */
export function pieceRolls(
  piece: InventoryArtifact | null,
  weights: Readonly<Record<string, number>>,
): { rolls: number; rollsByKey: Record<string, number> } {
  const rollsByKey: Record<string, number> = {};
  let rolls = 0;
  for (const sub of piece?.substats ?? []) {
    const avg = AVG_ROLL[sub.key];
    const w = weights[sub.key];
    if (!avg || !w) continue;
    const n = sub.value / avg;
    rollsByKey[sub.key] = n;
    rolls += n * w;
  }
  return { rolls, rollsByKey };
}

/** A % main stat at the piece's own rarity and level (the tables hold fractions). */
function mainPct(piece: InventoryArtifact): number {
  const value = artifactMainValue(piece.mainStatKey, piece.rarity, piece.level);
  return (value ?? 0) * 100;
}

/** Artifact-only % for one % stat key: substats plus a matching main stat. */
function artifactPct(view: RosterBuildView, key: string): number {
  let total = 0;
  for (const slot of INVENTORY_ARTIFACT_SLOTS) {
    const piece = view.piecesBySlot[slot];
    if (!piece) continue;
    if (piece.mainStatKey === key) total += mainPct(piece);
    for (const sub of piece.substats) if (sub.key === key) total += sub.value;
  }
  return total;
}

/** Artifact-only % for one stat in a build example (KQM total rolls + mains). */
function examplePct(example: CharacterBuildExample, key: string): number {
  const rolls = example.substat_rolls?.[key] ?? 0;
  const mains = Object.values(example.main_stats ?? {});
  const main = mains.includes(key) ? (MAIN_VALUE[key] ?? 0) : 0;
  return rolls * (AVG_ROLL[key] ?? 0) + main;
}

/** Baseline rolls every KQM sheet carries; ER beyond this is a real need. */
const BASELINE_ROLLS = 2;

/**
 * Fewest simulated teams behind an ER or Favonius CRIT check. With one or two
 * teams the need is one optimiser run's choice, not a real one (e.g. Kuki: one
 * team put 8 rolls in ER though she barely needs it).
 */
export const MIN_CHECK_TEAMS = 3;

function erCheck(
  view: RosterBuildView,
  builds: CharacterIndex,
): ArtifactStatCheck | null {
  const rec = builds.stat_recommendations;
  if (!rec?.enerRech_if_burst || rec.burst_teams < MIN_CHECK_TEAMS) return null;
  const examples = builds.build_examples ?? [];
  if (examples.length === 0) return null;
  // Most lenient example: only flag when below every team's ER.
  const target = Math.min(...examples.map((ex) => examplePct(ex, "enerRech_")));
  if (target <= BASELINE_ROLLS * AVG_ROLL.enerRech_! + 0.01) return null;
  const have = artifactPct(view, "enerRech_");
  const ok = have >= target - AVG_ROLL.enerRech_!;
  return {
    ok,
    have,
    target,
    detail: `ER from artifacts ${have.toFixed(0)}% · teams run ~${target.toFixed(0)}%`,
  };
}

/** Total CRIT Rate a Favonius holder should reach, in %. A first pick; may change. */
const FAVONIUS_CRIT_RATE = 40;

function canCheckCrit(
  input: AuditInput,
  builds: CharacterIndex,
  onFavonius: boolean,
): boolean {
  const { view } = input;
  const rec = builds.stat_recommendations;
  const weapon = view.weapon;
  return !!(
    onFavonius &&
    rec?.critRate_if_fav &&
    rec.fav_teams >= MIN_CHECK_TEAMS &&
    builds.build_examples?.some((ex) =>
      ex.weapon?.key?.startsWith("Favonius"),
    ) &&
    input.levelsKnown !== false &&
    view.progress.level > 0 &&
    view.progress.ascension != null &&
    weapon &&
    weapon.level > 0 &&
    weapon.ascension != null &&
    resolveWeaponStats(weapon.key, weapon.level, weapon.ascension) &&
    view.setCounts.every(
      ({ setKey, count }) => count < 2 || artifactSetName(setKey),
    ) &&
    Object.values(view.piecesBySlot).every(
      (piece) =>
        !piece ||
        (piece.level != null &&
          piece.rarity != null &&
          piece.substats.every(
            (sub) => sub.key !== "critRate_" || Number.isFinite(sub.value),
          )),
    )
  );
}

function critCheck(rate: number | undefined): ArtifactStatCheck | null {
  if (rate == null || !Number.isFinite(rate)) return null;
  const target = FAVONIUS_CRIT_RATE;
  // Sums like 5% + 35% can land just under 40%. This only absorbs float error.
  const ok = rate * 100 >= target - 1e-9;
  const rounded = round1(rate * 100);
  const have = !ok && rounded === target ? target - 0.1 : rounded;
  return {
    ok,
    have,
    target,
    detail: `Total CRIT Rate ${have}% · Favonius aim ${target}%`,
  };
}

/** Tiers where better substats can be flagged as worth fixing. */
const FLAG_TIERS = new Set(["solid", "high", "exceptional"]);

/**
 * Rolls can put a character on the list only when artifacts change damage a
 * solid amount. Modest characters still get a grade, shown quietly.
 */
export function rollsFlaggable(builds: CharacterIndex): boolean {
  if (artifactsNegligible(builds)) return false;
  const imp = builds.artifact_importance;
  if (!imp) return false;
  if (imp.tier) return FLAG_TIERS.has(imp.tier);
  return imp.mean_pct_gain >= 4;
}

const SLOT_LABEL: Record<InventoryArtifactSlot, string> = {
  flower: "Flower",
  plume: "Plume",
  sands: "Sands",
  goblet: "Goblet",
  circlet: "Circlet",
};

export function artifactSlotLabel(slot: InventoryArtifactSlot): string {
  return SLOT_LABEL[slot];
}

/**
 * Audit one character's equipped artifacts. Null when nothing is equipped
 * (no GOOD import, or bare character) or Builds has no usable data.
 */
type AuditInput = {
  levelsKnown?: boolean;
  guide?: ArtifactGuide;
  view: RosterBuildView;
  builds: CharacterIndex | null | undefined;
  getSetName?: (key: string) => string | null | undefined;
  translateStat?: (key: string) => string;
};
export function auditArtifacts(input: AuditInput): ArtifactAudit | null {
  const { view, builds } = input;
  if (!builds) return null;
  const equipped = INVENTORY_ARTIFACT_SLOTS.filter((s) => view.piecesBySlot[s]);
  if (equipped.length === 0) return null;

  const candidates = input.guide?.builds;
  if (!candidates?.length) return gradeBuild(input, builds);
  // A build whose set and mains both pass, then the closest set and mains. Guide
  // order settles ties. Substats stay out of it: without sims a build's rolls
  // are never flagged, so it would win over one that has them.
  const passes = (a: ArtifactAudit) => a.set.ok && a.mains.length === 0;
  return candidates
    .map((build) => gradeBuild(input, buildSummary(builds, build.id), build))
    .sort(
      (a, b) =>
        Number(passes(b)) - Number(passes(a)) ||
        Number(b.set.ok) - Number(a.set.ok) ||
        Number(!!a.set.fallback) - Number(!!b.set.fallback) ||
        a.mains.length - b.mains.length,
    )[0]!;
}

function gradeRank(rolls: ArtifactRollAudit | null) {
  return rolls ? ["poor", "fair", "good", "great"].indexOf(rolls.grade) : -1;
}

/** Whether our sims say anything about this character's gear. */
function hasSimGear(builds: CharacterIndex): boolean {
  return (
    builds.weapons.length > 0 ||
    builds.sets.length > 0 ||
    MAIN_SLOTS.some((slot) => builds.main_stats?.[slot]?.length > 0)
  );
}

function gradeBuild(
  input: AuditInput,
  builds: CharacterIndex,
  build?: GuideBuild,
): ArtifactAudit {
  const { view } = input;
  const setName = (key: string) => input.getSetName?.(key)?.trim() || key;
  const stat = (key: string) => input.translateStat?.(key) || key;

  // Without sims the checks below pass anything, so the guide has to decide.
  const guideOnly = !!build && !hasSimGear(builds);
  const sets = build && guidedSets(builds, build, view);
  const simSetOk = guideOnly
    ? build.sets.length === 0
    : setAxisOk(view, builds);
  const setOk = sets ? !sets.banned && (!!sets.match || simSetOk) : simSetOk;
  const top = sets ? sets.top : recommendedSets(builds)[0];
  const topKeys =
    top?.kind === "pair"
      ? (fillHalves(top.halves) ?? [])
      : top
        ? [top.key]
        : [];
  const topCount = top?.kind === "single" ? top.count : 2;
  const want = topKeys
    .map((key) => `${setName(key)} ${topCount}pc`)
    .join(" + ");
  const have = view.setCounts
    .map((r) => `${setName(r.setKey)} ${r.count}pc`)
    .join(" + ");
  const set: ArtifactAudit["set"] = {
    needs: sets?.needs,
    ...(setOk && sets?.match?.fallback ? { fallback: true } : {}),
    ok: setOk,
    detail: setOk
      ? have || "Set bonus not required"
      : `${have || "No set bonus"} · ${want ? `${want} recommended` : ""}`.trim(),
  };

  const checklist = artifactsNegligible(builds);
  const gear = critGear(view);
  const wanted = build
    ? {
        sands: guidedMains(builds, build, "sands", gear.onFavonius),
        goblet: guidedMains(builds, build, "goblet", gear.onFavonius),
        circlet: guidedMains(builds, build, "circlet", gear.onFavonius),
      }
    : undefined;
  const mains = MAIN_SLOTS.filter((slot) => {
    if (!guideOnly && mainStatSlotOk(view, builds, slot)) {
      const key = view.piecesBySlot[slot]?.mainStatKey;
      return (
        !!build && !!key && avoidedStats(build, slot, gear.onFavonius).has(key)
      );
    }
    if (guideOnly && !wanted?.[slot].length) return false;
    return (
      !wanted ||
      !wanted[slot].includes(view.piecesBySlot[slot]?.mainStatKey ?? "")
    );
  }).map((slot) => {
    const piece = view.piecesBySlot[slot];
    const want = (
      wanted
        ? wanted[slot]
        : mainStatOptions(builds, slot, {
            limit: MAIN_OK_MAX_RANK,
            ...gear,
          })
    ).map(stat);
    return {
      slot,
      detail: `${SLOT_LABEL[slot]} is ${piece ? stat(piece.mainStatKey) : "missing"} · ${want.join(" or ")} recommended`,
    };
  });

  const checkCrit = canCheckCrit(input, builds, gear.onFavonius);
  const sheet =
    build?.er || checkCrit
      ? computeRosterSheetStats({
          characterKey: builds.key,
          level: view.progress.level,
          ascension: view.progress.ascension,
          weaponKey: view.weapon?.key,
          weaponLevel: view.weapon?.level,
          weaponAscension: view.weapon?.ascension,
          pieces: Object.values(view.piecesBySlot),
        })
      : null;
  const totalEr = build?.er && sheet ? round1(sheet.enerRech * 100) : null;
  const target = build?.er?.note_below;
  const er = !build
    ? erCheck(view, builds)
    : totalEr != null && target != null
      ? {
          ok: totalEr >= target,
          have: totalEr,
          target,
          detail: `Energy Recharge ${totalEr}% \u00b7 target ${target}%`,
        }
      : null;
  const crit = checkCrit ? critCheck(sheet?.critRate) : null;
  const { rolls, pieces } = bestRolls(view, builds, build, totalEr);
  const weakPieces = rolls ? pieces.filter((p) => p.weak).length : 0;
  const needsAttention =
    !set.ok ||
    (!checklist && mains.length > 0) ||
    // Counts even when artifacts barely affect damage: Favonius needs crits.
    crit?.ok === false ||
    (rolls !== null && rolls.worthFixing !== "low");

  return {
    ...(guideOnly ? { guideOnly } : {}),
    ...(build?.id ? { buildId: build.id } : {}),
    buildName: build?.name,
    recommendations:
      sets && wanted
        ? {
            approved: sets.approved,
            equipped: setOk ? sets.equipped : [],
            mains: wanted,
          }
        : undefined,
    mainsMild: checklist,
    set,
    mains,
    er,
    crit,
    critGear: gear,
    rolls,
    pieces,
    weakPieces,
    needsAttention,
  };
}

function bestRolls(
  view: RosterBuildView,
  builds: CharacterIndex,
  build: GuideBuild | undefined,
  totalEr: number | null,
) {
  const weights = substatWeights(builds);
  if (!build) return scoreRolls(view, builds, weights);
  const fav = holdsFavonius(view);
  const excluded = avoidedStats(build, "substats", fav);
  for (const slot of MAIN_SLOTS) {
    for (const key of avoidedStats(build, slot, fav))
      if (FLAT_OF[key]) excluded.add(key);
  }
  for (const key of excluded) {
    delete weights[key];
    const flat = FLAT_OF[key];
    if (flat) delete weights[flat];
  }
  const sim = scoreRolls(view, builds, weights, build);
  const merged = { ...weights };
  for (const key of [
    ...build.must,
    ...build.nice,
    ...(fav ? (build.on_favonius?.must ?? []) : []),
  ]) {
    if (excluded.has(key)) continue;
    merged[key] = 1;
    const flat = FLAT_OF[key];
    if (flat) merged[flat] = 1;
  }
  const excess =
    build.er && totalEr != null
      ? Math.max(0, totalEr - build.er.count_until)
      : 0;
  const guided = scoreRolls(view, builds, merged, build, excess);
  // More options can raise the maximum. Keep the sim floor after exclusions.
  if (!sim.rolls) {
    if (guided.rolls) {
      guided.rolls.flaggable = false;
      guided.rolls.worthFixing = "low";
    }
    return guided;
  }
  if (
    !guided.rolls ||
    gradeRank(sim.rolls) > gradeRank(guided.rolls) ||
    sim.rolls.missingPct < guided.rolls.missingPct
  )
    return sim;
  return guided;
}

function scoreRolls(
  view: RosterBuildView,
  builds: CharacterIndex,
  weights: Record<string, number>,
  build?: GuideBuild,
  excess = 0,
) {
  const erSubs = Object.values(view.piecesBySlot).reduce(
    (n, p) => n + (p?.substats.find((s) => s.key === "enerRech_")?.value ?? 0),
    0,
  );
  const fraction = erSubs ? Math.max(0, 1 - excess / erSubs) : 1;
  const relevantKeys = Object.keys(weights);
  const maxBySlot = Object.fromEntries(
    INVENTORY_ARTIFACT_SLOTS.map((slot) => [
      slot,
      pieceMax(weights, slotMain(builds, slot, build)),
    ]),
  ) as Record<InventoryArtifactSlot, number>;
  const max = round1(Object.values(maxBySlot).reduce((a, b) => a + b, 0));
  const cutoffs = rollCutoffs(max);

  const pieces: ArtifactPieceAudit[] = INVENTORY_ARTIFACT_SLOTS.map((slot) => {
    const piece = view.piecesBySlot[slot];
    let { rolls, rollsByKey } = pieceRolls(piece, weights);
    if (rollsByKey.enerRech_ && fraction < 1) {
      rolls -= rollsByKey.enerRech_ * (1 - fraction);
      rollsByKey.enerRech_ *= fraction;
    }
    const weak =
      relevantKeys.length > 0 &&
      rolls + SLOT_LENIENCY[slot] < maxBySlot[slot] * CUTOFF_FRACTIONS.fair;
    return { slot, piece, rolls, rollsByKey, weak };
  });

  let rolls: ArtifactRollAudit | null = null;
  if (relevantKeys.length > 0) {
    const total = pieces.reduce((sum, p) => sum + p.rolls, 0);
    const shortfall = Math.max(0, 1 - total / cutoffs.great);
    const missingPct =
      shortfall * (builds.artifact_importance?.mean_pct_gain ?? 0);
    rolls = {
      relevantKeys,
      rolls: total,
      cutoffs,
      weights,
      max,
      grade: gradeForRolls(total, cutoffs),
      missingPct,
      // Modest characters are graded but never flagged.
      worthFixing: rollsFlaggable(builds)
        ? worthFixingLevel(missingPct)
        : "low",
      flaggable: rollsFlaggable(builds),
    };
  }

  return { rolls, pieces };
}

export type ArtifactChip = {
  text: string;
  /** Tooltip heading: what the chip is about. */
  title: string;
  /** strong = a fix to make; mild = worth a look; mark = main-stat issue. */
  tone: "strong" | "mild" | "mark" | "ok";
  detail: string;
};

/** Collapsed-row chips show only problems. */
export function artifactChips(audit: ArtifactAudit | null): ArtifactChip[] {
  if (!audit) return [];
  const chips: ArtifactChip[] = [];
  if (!audit.set.ok)
    chips.push({
      text: "✗ Set",
      title: "Artifact set",
      tone: "strong",
      detail: audit.set.detail,
    });
  if (audit.crit?.ok === false)
    chips.push({
      text: `CRIT ${audit.crit.have} → ${audit.crit.target}%`,
      title: "CRIT Rate on Favonius",
      tone: "strong",
      detail: audit.crit.detail,
    });
  for (const m of audit.mainsMild ? [] : audit.mains) {
    chips.push({
      text: `! ${SLOT_LABEL[m.slot]}`,
      title: "Main stat",
      tone: "mark",
      detail: m.detail,
    });
  }
  const r = audit.rolls;
  if (r && r.worthFixing === "low") {
    // Nothing to fix: still show the judgment, quietly.
    const label = { poor: "Poor", fair: "Fair", good: "Good", great: "Great" }[
      r.grade
    ];
    chips.push({
      text: `Artifacts · ${label}`,
      title: `Substats: ${label}`,
      tone: "ok",
      detail: r.flaggable
        ? `${r.rolls.toFixed(1)} rolls · target ${r.cutoffs.great} for Great`
        : `${r.rolls.toFixed(1)} rolls · target ${r.cutoffs.great} for Great · ${audit.guideOnly ? `no sims for this ${audit.buildId ? "build" : "character"} yet` : "artifacts change this character's damage only a little"}, so this is never flagged`,
    });
  } else if (r) {
    const n = audit.weakPieces;
    chips.push({
      text:
        n > 0
          ? `Artifacts · ${n} ${n === 1 ? "piece" : "pieces"}`
          : "Artifacts",
      title:
        n > 0
          ? `${n} ${n === 1 ? "piece" : "pieces"} with few useful rolls`
          : "Substats",
      tone: r.worthFixing === "high" ? "strong" : "mild",
      detail: `${r.rolls.toFixed(1)} rolls · target ${r.cutoffs.great} for Great`,
    });
  }
  return chips;
}
