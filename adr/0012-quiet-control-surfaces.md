# ADR-0012: Controls use quiet neutral surfaces, not gold outlines

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

The old rule (AGENTS.md "Control borders") gave every enabled control a solid
`--accent-1` gold border. On the full-art character browser, a row of gold
outlines (level chips, talent steppers, filters) competes with the character
art and the values the user is editing; the owner judged it too bold. The rule
had no ADR behind it. It existed to stop a different problem: low-opacity
`--accent-3` and washed-gold borders, which read murky on the dark page.

## Decision

- **Enabled controls** sit on a neutral surface: `--control-fill`
  (`--control-fill-hover` on hover), or a cream hairline where a fill would be
  lost. No border, or a transparent one so sizes stay stable.
- **Selected / on** reads by contrast, not colour: a cream fill with dark text,
  or an underline in the page's accent (the element colour in the character
  drawer).
- **Disabled** keeps silver/cream: dimmed foreground, no fill.
- **Gold is an accent, not an outline.** A view may use `--accent-1` for its one
  primary action, and gold stays on intentional accents. Never gold text on the
  black page base.
- **Outlines that remain** (focus ring, a highlighted slot) are white/silver,
  never gold. `--focus-ring` is silver.
- Still never low-opacity `--accent-3` or washed-gold borders.

## Consequences

- Existing gold-bordered controls (about a dozen declarations, mostly Settings
  and the boards) move to this when they're next touched; no sweep.
- Until they do, a page can mix both looks; new UI uses this one.
- Focus stays visible through `--focus-ring`, which no longer has to compete
  with a gold resting border.
