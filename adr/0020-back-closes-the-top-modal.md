# ADR-0020: Back closes the top modal

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `src/lib/ui/modal-history.test.ts`, `tests/phone.spec.ts`

## Context

On a phone, Back is how people dismiss what's on top. With the nav drawer, the
"Other teams" sheet or the planner's "Add character" open, Back left the page
instead. Only sheets whose selection is in the URL (`?c=`, `?item=`) closed.

## Decision

`ModalSheet` (ADR-0005) handles Back for every modal: one press closes the
topmost one and stays on the page. A modal that can't be closed right now
(`closeDisabled`) stays open. Pass `openInUrl` when opening the modal already
pushes a URL, so it doesn't take two presses.

`ui/modal-history.ts` keeps one history entry per open modal and adds or
removes entries when the numbers differ. The entries copy SvelteKit's
`history.state`, so the router treats them as the same page: no load, no
scroll change.

Rejected:

- **Cancelling in `beforeNavigate`:** it never runs when the page is the first
  in the tab, which is the usual case for a shared link.
- **Shallow `goto` per modal:** goes through the router's navigation hooks, and
  closing one modal while opening another removes the wrong entry.

## Consequences

- New modals get this without any code.
- It relies on SvelteKit ignoring moves between entries with the same state.
  If an upgrade changes that, `tests/phone.spec.ts` fails.
- A modal that opens by itself (patch notes) may still be skipped by Back:
  browsers ignore entries added without a tap.
