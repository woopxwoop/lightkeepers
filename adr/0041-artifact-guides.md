# ADR-0041: Artifact guides add picks unless a build excludes them

- **Status:** Proposed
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
barely affect damage, main stats and rolls are notes too.

## Consequences

The audit loads the guides only when artifact checks are on. The character
index and public Builds responses stay unchanged. The audit adds each
two-piece ER bonus once. The roster card and companion still use the
shared sheet without set bonuses, so their ER totals can differ from the
audit's.
