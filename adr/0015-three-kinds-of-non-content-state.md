# ADR-0015: Setup, error and empty are three different states

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only (an architecture test could later ban `EmptyState` with a retry `Button` inside it)

## Context

Every state where a view has no content renders the same `EmptyState` box:
raised surface, cream hairline, centred muted text, optional action. An audit
(Dec 2026) found 41 of them, plus two hand-rolled copies in
`PlannerItinerary`. They mean three different things:

- **Setup (4):** a prerequisite is missing and the tool cannot work at all —
  "Set up your roster to find Abyss clears…" (Abyss, Stygian, Pulls, Audit;
  Planner's "Create a goal" is the same idea, hand-rolled).
- **Error (19):** a request failed; 15 offer "Try again", 4 are dead ends
  (Planner cost data, Inventory, browse pane, a dev demo). One shows the raw
  `{error}` string (Teams).
- **Empty (18):** the query worked and returned nothing — "No characters
  match.", "No viable clears for your roster right now."

Because all three look identical, a page-blocking setup step reads as quietly
as a filter miss, and a transient failure looks like a permanent "nothing
here". The action drifts too: `PullsCta`, ad hoc `.pulls-cta` / `.audit-cta`
links, `.back-link`, and `Button` all appear; the two "Configure roster" links
(Abyss vs Stygian) are styled differently. Copy drifts ("Set up your roster to…"
vs "…in Settings to…", "Could not" vs "Couldn’t").

## Decision

Replace the one box with three components, chosen by *why* there is no content:

1. **`SetupGate`** — a missing prerequisite blocks the view.
   - Props: `kicker` (tool name), `title` (what you'll get, as an invitation),
     `lede` (one sentence), `href` + `action` label, optional secondary link.
   - Renders over a ghosted preview of the content (low-opacity skeleton of the
     board), left-aligned, with the view's one primary (gold) action
     (ADR-0012 allows exactly one).
   - Copy: title names the payoff ("Add your characters to see your clears"),
     CTA is a verb ("Set up roster"). Never "Configure".
2. **`ErrorRow`** — a request failed and may succeed on retry.
   - Props: `message`, `onretry` (required).
   - Renders inline where the content would be: one row, warning icon +
     message + secondary "Try again", a faint warm tint with a warm hairline
     all round; no centring. Sections that loaded on their own requests keep
     showing around it.
   - Copy: "Couldn't load {thing}." Never a raw error string — log it.
   - Retry is mandatory; a state with nothing to retry is not an `ErrorRow`.
3. **`EmptyState`** (kept, restyled) — the request worked; there's nothing.
   - Drops the box: a single muted line in the content's place, optional
     inline `.text-link` action ("Clear filters", "See pull suggestions").
   - Copy names the condition, not an apology: "No characters match these
     filters."

All three keep the page's structure: behind or below the message sits a
faded (`aria-hidden`) outline of what the view will show once the action
succeeds — the board for a gate or error, the unfiltered grid for an empty
filter result. Unaffected sections keep rendering normally.

Actions become uniform: `Button` gains an `href` prop (renders `<a>` with the
same variants), which replaces `PullsCta`, `.pulls-cta` and `.audit-cta`.

## Consequences

- All 43 sites migrate in one sweep (the list is small and mechanical):
  4 + Planner's 2 → `SetupGate`; 15 → `ErrorRow`; the 4 dead-end errors get a
  retry or are reclassified; 18 stay `EmptyState` with the new look.
- `PullsCta`, `.pulls-cta`, `.audit-cta` are deleted once unused.
- `SetupGate` needs a per-tool ghost preview; tools without one fall back to a
  plain ghost grid.
- Exceptions: inline "nothing" text inside a dense component (`.chart-empty`,
  `.build-empty`, `.team-empty`) stays as it is — it is already the unboxed
  empty treatment.
