/**
 * The builds of a character whose artifact guide has several, attached to the
 * Builds summary as `builds` (ADR-0051): our sims' numbers for each build, when
 * the CDN has them, with that build's talent and weapon guide.
 */
import { loadArtifactGuides } from "#lib/equipment/equipment-data.js";
import { emptySummary } from "#lib/server/game-builds.js";
import { withTalentGuide } from "#lib/server/talent-guides.js";
import { withWeaponGuide } from "#lib/server/weapon-guides.js";
import type { BuildSummary, CharacterIndex } from "#lib/types/investment.js";

/** Characters with more than one build, and each build's id and name. */
export const SEPARATE_BUILDS: ReadonlyMap<
  string,
  { id: string; name: string }[]
> = new Map(
  [...(await loadArtifactGuides())].flatMap(([key, { builds }]) => {
    const named = builds.flatMap(({ id, name }) => (id ? [{ id, name }] : []));
    return named.length > 1 ? [[key, named] as const] : [];
  }),
);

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
    return { ...build, id, name };
  });
  return { ...merged, builds };
}
