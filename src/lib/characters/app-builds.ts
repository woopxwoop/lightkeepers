/**
 * The Builds tab for the companion app (docs/sync-characters.md): the site's
 * recommendations as names, icons and ready-made text, so the app has no build
 * logic of its own. Call `ensureEquipmentData()` first.
 */
import {
  fillHalves,
  MAIN_STAT_SLOTS,
  weaponPicks,
  type RecommendedSet,
} from "#lib/characters/character-builds.js";
import { buildGuide, buildSummary } from "#lib/characters/build-summary.js";
import {
  kitConstellation,
  kitSkillIcon,
  mainPickName,
  substatPickName,
} from "#lib/characters/character-builds-panel.js";
import {
  formatGain,
  INVEST_TIER_SHORT,
  investTip,
  type InvestKind,
} from "#lib/characters/invest-cards.js";
import {
  investSections,
  talentTargets,
  lowPriorityTalents,
  type InvestCardRow,
} from "#lib/characters/invest-sections.js";
import {
  artifactSetIconSrc,
  artifactSetName,
  weaponIconSrc,
  weaponName,
  weaponStars,
} from "#lib/equipment/equipment-data.js";
import { reactionName } from "#lib/characters/reactions.js";
import {
  mainPicks,
  setPicks,
  setTeammate,
  substatPicks,
  type ArtifactGuide,
  type Teammate,
} from "#lib/roster/artifact-guides.js";
import type { CharacterKit } from "#lib/types/character-kit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import { artifactSlotIconUrl, statIconUrl } from "#lib/utils.js";

const weapon = (key: string) => ({
  name: weaponName(key) ?? key,
  icon: weaponIconSrc(key),
});

const artifacts = (key: string) => ({
  name: artifactSetName(key) ?? key,
  icon: artifactSetIconSrc(key),
});

function needsName(needs: Teammate): string {
  if ("element" in needs) return needs.element;
  if ("reaction" in needs) return reactionName(needs.reaction);
  // A GOOD key is the name without its spaces.
  return needs.character.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
}

const usable = (fallback: boolean | undefined) =>
  fallback ? { fallback: true as const } : {};

/** One tile. `wants` lists the pieces it takes, by any of the named sets. */
function setTile(set: RecommendedSet) {
  const needs = setTeammate(set);
  const extra = {
    ...(set.needsElement ? { element: set.needsElement } : {}),
    ...(needs ? { teams: `${needsName(needs)} teams` } : {}),
    ...usable(set.fallback),
  };
  if (set.kind === "single") {
    const { name, icon } = artifacts(set.key);
    return {
      name,
      icons: [icon],
      wants: [{ sets: [name], count: set.count }],
      ...extra,
    };
  }
  const shown = (fillHalves(set.halves) ?? []).map(artifacts);
  return {
    name: shown.map(({ name }) => name).join(" + "),
    icons: shown.map(({ icon }) => icon),
    wants: set.halves.map((half) => ({
      sets: half.map((key) => artifacts(key).name),
      count: 2,
    })),
    ...extra,
  };
}

function investRow(kind: InvestKind, row: InvestCardRow) {
  const from = row.weaponKey ? weapon(row.weaponKey) : row;
  return {
    name: from.name,
    icon: from.icon ?? null,
    rank: row.rank ?? null,
    gain: row.gain === null ? null : formatGain(row.gain),
    tier: row.priority ? INVEST_TIER_SHORT[row.priority] : null,
    bar: Math.round(row.bar),
    tone: row.tone,
    crown: row.crown ? formatGain(row.crown.gain) : null,
    tip: investTip(kind, row),
  };
}

/** Keep the ranked investment rows for 0.3.0. New windows show this list instead. */
function appTalents(
  kit: Pick<CharacterKit, "skills">,
  summary: CharacterIndex,
) {
  const rows = talentTargets(kit, summary);
  const lowPriority = lowPriorityTalents(rows, summary);
  const targets = lowPriority
    ? []
    : rows.map((row) => {
        const [step, range] = investTip("talent", row);
        const tip =
          row.gain == null
            ? []
            : [`${step} · ${formatGain(row.gain)} DPS`, range!];
        if (row.crown)
          tip.push(`Lv 9 → 10 · ${formatGain(row.crown.gain)} DPS`);
        return {
          name: row.name,
          icon: row.icon,
          level: row.level,
          crown: row.level === 10 && !!row.crown,
          tip,
        };
      });
  return { targets, lowPriority };
}

/** What the Builds tab recommends for one summary. */
function recommended(
  kit: Pick<CharacterKit, "skills" | "constellations" | "rarity">,
  summary: CharacterIndex,
  guide: ArtifactGuide | undefined,
) {
  const weapons = weaponPicks(summary, (key) => weaponStars(key) ?? 0);
  return {
    weapons: [
      ...weapons.best.map(weapon),
      ...weapons.usable.map((key) => ({ ...weapon(key), ...usable(true) })),
    ],
    sets: setPicks(summary, guide).map(setTile),
    mainStats: MAIN_STAT_SLOTS.map(({ key, label }) => ({
      slot: label,
      icon: artifactSlotIconUrl(key),
      stats: mainPicks(summary, guide, key).map(mainPickName),
    })),
    substats: substatPicks(summary, guide).map((pick) => ({
      name: substatPickName(pick),
      icon: statIconUrl(pick.key),
    })),
    talents: appTalents(kit, summary),
    invest: investSections(kit, summary).map(
      ({ kind, title, subtitle, simMissing, rows }) => ({
        title,
        subtitle,
        fromGuide: simMissing,
        rows: rows.map((row) => investRow(kind, row)),
      }),
    ),
  };
}

/** `outdated`: the character changed since the sims, so there are no builds. */
export function appBuilds(
  kit: Pick<CharacterKit, "title" | "skills" | "constellations" | "rarity">,
  summary: CharacterIndex | null,
  guide?: ArtifactGuide,
) {
  const outdated = summary?.upToDate === false;
  return {
    title: kit.title ?? "",
    skills: {
      normal: kitSkillIcon(kit, "normal"),
      skill: kitSkillIcon(kit, "skill"),
      burst: kitSkillIcon(kit, "burst"),
    },
    constellations: [1, 2, 3, 4, 5, 6].map((c) => kitConstellation(kit, c)),
    outdated,
    builds: summary && !outdated ? recommended(kit, summary, guide) : null,
    // Older apps read `builds` alone, so it stays the mix of every build.
    ...(summary?.builds && !outdated
      ? {
          separateBuilds: summary.builds.map(({ id, name }) => ({
            id,
            name,
            ...recommended(
              kit,
              buildSummary(summary, id),
              buildGuide(guide, id),
            ),
          })),
        }
      : {}),
  };
}
export type AppBuilds = ReturnType<typeof appBuilds>;
