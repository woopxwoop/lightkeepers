/**
 * One build of a character with several (ADR-0051). The server lists them in
 * `builds`, so code that takes a summary takes one build's without knowing.
 */
import type { ArtifactGuide } from "#lib/roster/artifact-guides.js";
import type { CharacterIndex } from "#lib/types/investment.js";

/**
 * The summary of build `id`, or of the first without a match. Numbers the
 * build lacks stay missing, and so do the game's picks: the summary's own cover
 * every build. A character
 * with one build keeps the summary as it is.
 */
export function buildSummary(
  summary: CharacterIndex,
  id?: string | null,
): CharacterIndex {
  const build = summary.builds?.find((b) => b.id === id) ?? summary.builds?.[0];
  if (!build) return summary;
  const { id: _id, name: _name, ...own } = build;
  const { key, upToDate, impact_tiers, notes } = summary;
  return { key, upToDate, impact_tiers, notes, ...own };
}

/** The guide with only that build, or the whole guide when it has no such one. */
export function buildGuide(
  guide: ArtifactGuide | undefined,
  id: string | null | undefined,
): ArtifactGuide | undefined {
  const build = id && guide?.builds.find((b) => b.id === id);
  return guide && build ? { ...guide, builds: [build] } : guide;
}
