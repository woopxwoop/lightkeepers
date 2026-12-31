# ADR-0051: A character with several builds gets numbers per build

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `separate-builds.test.ts`; `test_team_builds.py` in the scripts repo

Amends ADR-0041, ADR-0048 and ADR-0050.

## Context

Several characters had two builds in `artifact-guides.json`. Builds mixed them:
Raiden showed Hyperbloom's EM beside Burst damage's Energy Recharge, one talent
order, and percentages averaged over teams that play her in different ways.
Level 90 is worth 15.6% to Hyperbloom Raiden and 1.9% to Burst Raiden, but the
page said 8.9% to both.

## Decision

The owner chose a switch at the top of Builds, with talents and weapons per
build, and the Audit and planner following the build.

**Which team is which build.** A person labels each simmed team in the scripts
repo's `team-builds.json`, by what the character does in that rotation: on
field, or only a Skill for Hyperbloom. Gear is only a cross-check. Each label
has a one-line reason. A team that fits no build, or both, stays unlabelled,
counts for neither and is listed for the owner.

**Which numbers.** Every sim of a team carries the team's label, since it plays
the same rotation. A constellation step is averaged over that build's teams
only, always against the step before in the same team. A constellation or
signature run whose set or main stats move to the other build's is listed, not
averaged: the playstyle may change there.

**No numbers means none.** A build without runs for a step shows no number,
never the mixed one. It still shows its guides.

**One way to read a build.** The server lists the builds in the summary's
`builds`, with each one's talent and weapon guide. `buildSummary()` and
`buildGuide()` cut a summary and guide down to one, and everything else takes
those as it always has. The shown build is then the guide's only one, so it adds
its own stats, where ADR-0041 let only the first build add any. Sets our sims
use still show unless that build excludes them, so a team's card never wears a
set the page leaves out.

The game's own picks (ADR-0027) are one list per character, so these builds
leave them out.

**Whose build.** The Audit's artifact check judges the worn gear by each build's
own sims and guide. It picks the build whose set and main stats fit best, and
the guide's first on a tie or when nothing is worn. Substats don't count: a
build without sims never has its rolls flagged, so it would win by default.
`wornBuildId()` is the only place that decides. The Audit, new planner goals,
the companion and the switch's starting side all use it.

## Consequences

Raiden, Mavuika, Cyno and Mizuki have the switch. The owner removed on-field
Venti and on-field Lauma from the guides: both are niche and have no sims.

Talent targets change only where a build's sims or talent guide differ. Goals a
player already has stay as they are.

Until the first upload with per-build numbers, these builds show only their
guides. A character with one build is unchanged everywhere.

The Audit page now loads artifacts even while artifact checks are off, to pick
the build.

The pipeline reuses the team's set in constellation and signature runs, so a
better set at C2 would not be noticed. Field time is recorded for each team's
base run only.

The companion API keeps the mixed `builds` for older apps and adds
`separateBuilds`.
