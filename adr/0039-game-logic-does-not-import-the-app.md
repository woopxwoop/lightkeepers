# ADR-0039: Game logic doesn't import loading, stores or UI

- **Status:** Accepted (2026-12-23)
- **Decider:** repo owner
- **Enforced by:** review only until the four imports below move; then an
  architecture test rule

## Context

The domain folders in `src/lib` ([ADR-0003](0003-domain-folders-in-lib.md)) hold
the game logic: `equipment`, `roster`, `planner`, `boards`, `characters`,
`investment`, `research` and `patch-notes`. The desktop app's pages will share
that logic, but not the site's stores or SvelteKit
([ADR-0038](0038-app-pages-in-the-site-repo.md)).

Four imports outside tests get in the way:

- `planner/planner-goal-edits.ts` calls the character summary loader in `app`.
- `characters/character-list-query.svelte.ts` uses a page helper from `ui`.
- `boards/pull-view.ts` takes a type from `stores`.
- `boards/stygian-board.ts` takes a type from `app`.

## Decision

Domain folders may import each other and the shared basics (`utils`,
`definitions`, `types` and so on). They don't import `app`, `stores`, `ui` or
`server`, not even for a type. When logic needs loaded data, the caller passes
it in.

## Consequences

- The four imports move first: the two types go to the domain folder that uses
  them, the summary is passed in, and the list query moves next to its page.
- After that, a test checks the rule with no list of exceptions.
- Callers of the goal helpers pass one more argument.
- Domain folders can still import each other in both directions, as `planner` and
  `roster` do.
