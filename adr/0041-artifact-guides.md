# ADR-0041: Artifact guides add picks unless a build excludes them

- **Status:** Proposed, except two Builds rules, Accepted (2026-12-31): the 9% rule and guide stats on Builds
- **Decider:** repo owner
- **Enforced by:** review and artifact guide tests

## Context

The sims cover damage builds better than shields. For example, Zhongli's
Burst benefits from Geo damage, but his shield scales with HP. A single
list of good stats can reward the wrong gear.

## Decision

Grade each build separately. Start with the existing recommendations and
add the guide's picks. Only that build's `avoid` list can remove one.
Excluding ATK%, DEF% or HP% also removes the corresponding flat rolls.
Favonius lifts only CRIT Rate exclusions. Count both `must` and `nice`
rolls, with unlisted sim picks treated as nice.

Cap the guide's ER roll credit at `count_until`. Compare that score with
the sim score after exclusions and keep the better grade and priority.
Adding options can raise the maximum possible rolls, so even a guide
without an ER cap needs this comparison.

Prefer a build that passes, then one that matches the set, has fewer
wrong mains and grades better on rolls. Break ties in guide order.
Teammate requirements and low ER are notes. For characters whose artifacts
barely affect damage, main stats and rolls are notes too. Too little CRIT
Rate on a Favonius holder always counts, because the weapon needs crits to
restore Energy.

A set is labelled with a reaction ("Stellar Swirl teams") when its bonus
needs one that a teammate must supply in some of the character's teams,
and never when the character's own kit causes it.

A character without sims is graded from the guide alone (owner's choice).
A set or main stat that neither the guide nor the game recommends fails.
Rolls get a grade but never flag them, since nothing measured what
artifacts are worth. Without a guide such a character stays ungraded.

A set can be marked `fallback`: usable, but less recommended (owner's
choice). It passes like any other, sorts after every other pick, and shows
as "Usable" with the better sets listed. It never flags anyone.

**The 9% rule (Accepted 2026-12-31).** On Builds, a guide set that our sims
put 9% or more behind goes under "Also usable". The number is the median team
DPS loss, rounded to a whole percent. The set stays in the normal list when
it, or the best set in our sims, needs a teammate: outside that team the
comparison doesn't apply. Sets the sims or the game recommend never move, and
the audit doesn't use the number.

**Guide stats on Builds (Accepted, owner, 2026-12-31).** The guide's main
stats follow the sims' and the game's, which keep their order. They are
marked and say "From our guide". Only the guide's first build, the
character's main role, adds any: the others are for other teams. A CRIT Rate
circlet that the guide wants only on a Favonius weapon says so, unless one of
our example builds wears it with another weapon.

A sim main stat that the first build excludes is hidden, unless another build
wants it, or the guide wants it on a Favonius weapon and our examples wear it
that way. It stays where the first build names no stat for that slot. A
substat listed only because it was that main stat goes too.

Substats that the first build excludes are hidden too, unless another build
wants them. CRIT Rate that the guide wants only on a Favonius weapon stays,
says so like the circlet does, and goes last. Nothing is hidden where the first
build names no `must`.

Substats the first build calls a `must` follow the listed ones, with the same
mark. Missing `nice` ones are left out. Where only the game lists any, the CRIT
Rate for a Favonius weapon is added too. "Also a main on" follows the main stats
shown, the guide's included. The audit uses none of this.

## Consequences

The audit loads the guides only when artifact checks are on. The Builds tab
adds their sets too (owner's choice, 2026-12-31): after the sims' and the
game's picks, or first when there are no sims. Where neither our
sims nor the game list any main stats or substats, those of all the guide's
builds show. The
character index never carries these guides. The public Builds response for the desktop app has
only the merged list. The audit, roster card and
companion use the same sheet total for ER, including two-piece bonuses.
