/**
 * Endgame boards for a player who hasn't saved a roster: the most used teams,
 * solved as if they owned every character.
 */

/** Everyone on any of these teams, as the solver's "owned" set. */
export function everyCharacterIn(
  teams: readonly { members: string[] | null }[],
): Set<string> {
  return new Set(teams.flatMap((team) => team.members ?? []));
}

/**
 * `usage_rate` for display: of the players who own all of the team's
 * characters, the share that used it. Not a share of every player.
 */
export function ownerShare(team: { usage_rate: number | null }): string {
  const rate = team.usage_rate ?? 0;
  return rate < 1 ? "<1%" : `${Math.round(rate)}%`;
}
