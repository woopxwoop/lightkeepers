# ADR-0016: Ranked lists show one item in a detail pane, selected via `?c=`

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

Build Audit listed up to ~90 characters, each row carrying every level step,
every artifact chip, its own Add to Planner button and an expand toggle that
opened the artifact grade inline. Scanning the queue meant reading dozens of
chips; opening one row pushed the rest down, so comparing two characters or
keeping your place was hard. There was no overview of how many characters
needed talents versus artifacts.

The Characters page already keeps its selection in the URL (`?c=`, shallow
`goto`) and shows the character in a drawer.

## Decision

A tool page that ranks characters and has more to say about each than fits
in a row uses a list and a detail pane:

1. **Rows stay slim:** portrait, name, one number (e.g. usage) and at most two
   short tags. No per-row actions; actions live in the detail.
2. **Selection is `?c=<nameId>`**, written with a shallow `goto` like the
   Characters page. Filters that change the list are their own query key
   (`?show=` on Build Audit) and clear `c`.
3. **Wide (≥ 900px):** list and a sticky detail pane side by side. The pane
   always shows someone: the requested row, else the first. A stale `c` falls
   back to the first row instead of showing a character the list doesn't.
4. **Narrow:** the list alone; a pick pushes `?c=` (so Back closes it; closing it any other way steps off that
   entry, `ui/url-pick.ts`) and
   opens the detail in `ModalSheet size="bottom"`. No `c`, no sheet.
5. **↑/↓** inside the list move the selection with focus.
6. Summary counts above the list double as its filter, in neutral control
   surfaces (ADR-0012); the page's one gold action stays in the header.

Pure pieces (filtering, selection fallback, row tags) live in a tested domain
module (`src/lib/roster/audit-view.ts`); the detail component sits beside the
route.

## Consequences

- One place for numbers per character, so the list can be scanned and the
  detail can grow (pieces, meters) without lengthening every row.
- Deep links to a character's audit work (`/tools/audit?c=Furina`).
- Per-row Add to Planner is one click further away; "Add N to Planner" in the
  header covers the bulk case.
- Characters uses a drawer, not a side pane: its grid is the content and a
  pane would halve it. Pages adopting this should pick one of the two rather
  than invent a third.
