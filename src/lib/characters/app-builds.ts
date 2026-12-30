/**
 * The Builds tab for the companion app (docs/sync-characters.md): the site's
 * recommendations as names, icons and ready-made text, so the app has no build
 * logic of its own. Call `ensureEquipmentData()` first.
 */
import {
  fillHalves,
  MAIN_STAT_SLOTS,
  mainStatPicks,
  recommendedSets,
  recommendedWeapons,
  substatOptions,
  type RecommendedSet,
} from "#lib/characters/character-builds.js";
import {
  kitConstellation,
  kitSkillIcon,
  mainStatName,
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
import type { CharacterKit } from "#lib/types/character-kit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import {
  artifactSlotIconUrl,
  statIconUrl,
  translateStatKey,
} from "#lib/utils.js";

const weapon = (key: string) => ({
  name: weaponName(key) ?? key,
  icon: weaponIconSrc(key),
});

const artifacts = (key: string) => ({
  name: artifactSetName(key) ?? key,
  icon: artifactSetIconSrc(key),
});

/** One tile. `wants` lists the pieces it takes, by any of the named sets. */
function setTile(set: RecommendedSet) {
  const element = set.needsElement ? { element: set.needsElement } : {};
  if (set.kind === "single") {
    const { name, icon } = artifacts(set.key);
    return {
      name,
      icons: [icon],
      wants: [{ sets: [name], count: set.count }],
      ...element,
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
    ...element,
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

/** `outdated`: the character changed since the sims, so there are no builds. */
export function appBuilds(
  kit: Pick<CharacterKit, "title" | "skills" | "constellations" | "rarity">,
  summary: CharacterIndex | null,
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
    builds:
      summary && !outdated
        ? {
            weapons: recommendedWeapons(
              summary,
              (key) => weaponStars(key) ?? 0,
            ).map(({ key }) => weapon(key)),
            sets: recommendedSets(summary).map(setTile),
            mainStats: MAIN_STAT_SLOTS.map(({ key, label }) => ({
              slot: label,
              icon: artifactSlotIconUrl(key),
              stats: mainStatPicks(summary, key).map((s) =>
                mainStatName(s.key),
              ),
            })),
            substats: substatOptions(summary).map(({ key }) => ({
              name: translateStatKey(key),
              icon: statIconUrl(key),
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
          }
        : null,
  };
}
export type AppBuilds = ReturnType<typeof appBuilds>;
