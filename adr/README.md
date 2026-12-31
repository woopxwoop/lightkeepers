# Architecture decision records

One short file per decision that shapes how this codebase looks: what was
decided, why, and what it costs. Rules in `ARCHITECTURE.md`, the agent docs,
and `src/lib/architecture.test.ts` should cite the ADR they come from.

**Status is the owner's call.** Anyone (including an agent) may write a
**Proposed** ADR; it becomes **Accepted** only when the repo owner says so. A
rule with no accepted ADR behind it is a suggestion, not a convention.
Superseded ADRs stay, marked **Superseded by ADR-NNNN**.

New ADR: copy [`template.md`](template.md) to the next number, keep it under a
page, and add it to the table.

| #                                                       | Decision                                               | Status   |
| ------------------------------------------------------- | ------------------------------------------------------ | -------- |
| [0001](0001-record-architecture-decisions.md)           | Record architecture decisions                          | Accepted |
| [0002](0002-one-entry-point-per-concern.md)             | One entry point per concern ("lanes")                  | Accepted |
| [0003](0003-domain-folders-in-lib.md)                   | `src/lib` grouped by domain                            | Accepted |
| [0004](0004-errors-become-responses-via-helpers.md)     | Errors become responses through shared helpers         | Accepted |
| [0005](0005-modalsheet-one-modal-shell.md)              | One modal shell (`ModalSheet`) with one fixed look     | Accepted |
| [0006](0006-component-size-budget.md)                   | Components stay under 600 lines (budget ratchet)       | Accepted |
| [0007](0007-bound-every-upstream-call.md)               | Bound every upstream call; caches fail open            | Accepted |
| [0008](0008-lazy-load-heavy-static-data.md)             | Heavy static data loads on demand                      | Accepted |
| [0009](0009-stores-one-module-per-concern.md)           | Stores: one module per concern, explicit coordination  | Accepted |
| [0010](0010-enforce-checkable-rules-in-tests.md)        | Checkable rules live in tests; judgment rules in docs  | Accepted |
| [0011](0011-verify-refactors-by-computed-style-diff.md) | Verify visual refactors by computed-style diff         | Accepted |
| [0012](0012-quiet-control-surfaces.md)                  | Controls use quiet neutral surfaces, not gold outlines | Proposed |
| [0013](0013-separate-rate-budget-for-public-reads.md)   | Separate rate budget for cached public reads           | Proposed |
| [0014](0014-one-endgame-board-two-routes.md)            | One endgame board behind two routes; build-your-board  | Proposed |
| [0015](0015-three-kinds-of-non-content-state.md)        | Setup, error and empty are three different states      | Proposed |
| [0016](0016-ranked-list-with-detail-pane.md)            | Ranked lists show one item in a detail pane (`?c=`)    | Proposed |
| [0017](0017-nav-sections.md)                            | Nav sections are the questions a player brings         | Accepted |
| [0018](0018-emote-labels-card-characters.md)            | Small labels use headshot/emote; teams use cards       | Proposed |
| [0019](0019-checks-run-without-being-asked.md)          | Checks run without being asked: CI gate, agent hooks   | Proposed |
| [0020](0020-back-closes-the-top-modal.md)               | Back closes the top modal                              | Proposed |
| [0021](0021-show-dont-tell.md)                          | Show, don't tell: short UI text, or none               | Accepted |
| [0024](0024-predicted-abyss-teams.md)                   | Predict Abyss teams until usage data arrives           | Proposed |
| [0025](0025-approved-artifact-sets.md)                  | Artifact sets are compared within each team            | Proposed |
| [0026](0026-one-character-view.md)                      | One character view, in the drawer and on its page      | Proposed |
| [0027](0027-game-recommended-artifacts.md)              | The game's recommended artifacts follow our sims       | Proposed |
| [0028](0028-sync-keys.md)                               | The companion uses an app key for game data and goals  | Proposed |
| [0029](0029-parallel-agent-work.md)                     | Agents work in parallel from written briefs            | Proposed |
| [0030](0030-companion-distribution.md)                  | Distribute the companion app                           | Proposed |
| [0031](0031-planner-overlay.md)                         | The companion shows planner progress over the game     | Proposed |
| [0032](0032-game-account-profiles.md)                   | One game account per server                            | Accepted |
| [0033](0033-companion-upload-format.md)                 | The site owns the companion upload format              | Proposed |
| [0034](0034-battle-records-and-usage.md)                | Battle records and Lightkeepers usage                  | Accepted |
| [0035](0035-prove-logic-changes.md)                     | Logic changes are proved by tests that can fail        | Accepted |
| [0036](0036-battle-teams-from-the-game.md)              | Battle teams read from the game                        | Accepted |
| [0037](0037-edit-goals-from-the-companion.md)           | The companion can edit planner goals                   | Accepted |
| [0038](0038-app-pages-in-the-site-repo.md)              | The desktop app's pages live in the site repo          | Accepted |
| [0039](0039-game-logic-does-not-import-the-app.md)      | Game logic doesn't import loading, stores or UI        | Accepted |
| [0040](0040-live-stygian.md)                            | Show Stygian bosses when their cycle opens             | Accepted |
| [0041](0041-artifact-guides.md)                         | Artifact guides add picks unless a build excludes them | Proposed |
| [0042](0042-ignored-characters-list.md)                 | The ignored list saves itself, leaves with the account | Proposed |
| [0043](0043-pull-history.md)                            | Save wish history with the game UID; only ever add     | Proposed |
| [0044](0044-owned-materials.md)                         | Owned materials are saved with their roster            | Accepted |
| [0045](0045-companion-sends-materials.md)               | The companion sends owned materials                    | Accepted |
| [0046](0046-redemption-codes.md)                        | A code shows only while two sources agree it works     | Accepted |
| [0047](0047-clips-in-patch-notes.md)                    | Patch notes can show clips                             | Proposed |
| [0048](0048-talent-guides.md)                           | Talent guides raise targets, never lower them          | Proposed |
| [0049](0049-companion-pull-history.md)                  | The companion can add pulls for one game UID           | Proposed |
| [0050](0050-weapon-guides.md)                           | Weapon guides stay apart from simmed weapons           | Accepted |
| [0051](0051-separate-builds.md)                         | A character with several builds gets numbers per build | Proposed |
