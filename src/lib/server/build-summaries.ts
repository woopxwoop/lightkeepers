/**
 * The builds of a character whose artifact guide has several, attached to the
 * Builds summary as `builds` (ADR-0051): our sims' numbers for each build, when
 * the CDN has them, with that build's talent and weapon guide.
 */
import { loadArtifactGuides } from "#lib/equipment/equipment-data.js";
import { emptySummary } from "#lib/server/game-builds.js";
import { withTalentGuide } from "#lib/server/talent-guides.js";
import { withWeaponGuide } from "#lib/server/weapon-guides.js";
import { isSameSet } from "#lib/characters/character-builds.js";
import { guideSet, type GuideBuild } from "#lib/roster/artifact-guides.js";
import type {
  BuildSummary,
  CharacterGameBuild,
  CharacterIndex,
} from "#lib/types/investment.js";

const GUIDES = await loadArtifactGuides();

/** Characters with more than one build, and each build's id and name. */
export const SEPARATE_BUILDS: ReadonlyMap<
  string,
  { id: string; name: string }[]
> = new Map(
  [...GUIDES].flatMap(([key, { builds }]) => {
    const named = builds.flatMap(({ id, name }) => (id ? [{ id, name }] : []));
    return named.length > 1 ? [[key, named] as const] : [];
  }),
);

/**
 * The game's picks that this build's guide lists too. The game has one list per
 * character and doesn't say which build a pick is for.
 */
function gamePicksFor(
  game: CharacterGameBuild,
  build: GuideBuild,
): CharacterGameBuild {
  const main = (slot: "sands" | "goblet" | "circlet") =>
    game.main_stats[slot].filter((key) => build[slot].includes(key));
  return {
    sets: game.sets.filter((set) =>
      build.sets.some((listed) => isSameSet(guideSet(set), guideSet(listed))),
    ),
    main_stats: {
      sands: main("sands"),
      goblet: main("goblet"),
      circlet: main("circlet"),
    },
    substats: game.substats.filter(
      (key) => build.must.includes(key) || build.nice.includes(key),
    ),
  };
}

/** Add every guide build. One without sims gets its guides and no numbers. */
export function withBuilds(
  key: string,
  summary: CharacterIndex | null,
): CharacterIndex | null {
  const named = SEPARATE_BUILDS.get(key);
  if (!summary || (!named && !summary.builds)) return summary;
  const { builds: simmed, ...merged } = summary;
  if (!named) return merged;
  const builds = named.map(({ id, name }): BuildSummary => {
    const sims = simmed?.find((build) => build.id === id);
    const { key: _key, ...build } = withWeaponGuide(
      key,
      withTalentGuide(key, { ...emptySummary(key), ...sims }, id),
      id,
    );
    const guide = GUIDES.get(key)?.builds.find((b) => b.id === id);
    return {
      ...build,
      ...(merged.game_build && guide
        ? { game_build: gamePicksFor(merged.game_build, guide) }
        : {}),
      id,
      name,
    };
  });
  return { ...merged, builds };
}
