# ADR-0012: Controls use quiet neutral surfaces, not gold outlines

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `tests/text-color.spec.ts` for small text; review for the rest

## Context

The old rule (AGENTS.md "Control borders") gave every enabled control a solid
`--accent-1` gold border. On the full-art character browser, a row of gold
outlines (level chips, talent steppers, filters) competes with the character
art and the values the user is editing; the owner judged it too bold. The rule
had no ADR behind it. It existed to stop a different problem: low-opacity
`--accent-3` and washed-gold borders, which read murky on the dark page.

The same washed gold was also the colour of small text. In December 2026 the
owner found it hard to read there and asked for white, while keeping the warm
colours on the home page, buttons and larger text.

## Decision

- **Text colour follows size, with one cutoff: 18px.** Text under 18px is
  neutral white (`--foreground-color`, `--foreground-mid`). Text of 18px and up,
  such as page titles and large numbers, keeps the warm `--display-color` or an
  accent. Solid fills and lines are not text and stay warm too.
  - The home page keeps its accent colours at any size.
  - Colours that carry a meaning (an element, a gain, a problem) and icons such
    as stars are not covered.
  - A player's own Text and Secondary text colours replace both sizes.
- **Enabled controls** sit on a neutral surface: `--control-fill`
  (`--control-fill-hover` on hover), with no outline and one height
  (`--control-height`). The shared `.control` class holds this.
- **Panels** are filled and have no outline. The fill already separates them
  from the page.
- **Headings and labels** are normal case, not spaced capitals.
- **Selected / on** reads by contrast, not colour: a cream fill with dark text,
  a brighter neutral fill on the current nav section, or an underline in the
  page's accent (the element colour in the character
  drawer).
- **Disabled** is dimmed to half opacity.
- **Gold is an accent, not an outline.** A view may use `--accent-1` for its one
  primary action, and gold stays on intentional accents. The primary button stays gold
  with dark text. Never gold text on the black page base. In the desktop app it is
  white with dark text instead (`app-pages/src/primary.css`), the owner's choice.
- **Outlines that remain** (focus ring, a highlighted slot) are white/silver,
  never gold. `--focus-ring` is silver.
- Still never low-opacity `--accent-3` or washed-gold borders.

## Consequences

- `tests/text-color.spec.ts` fails if small text on the main pages turns warm.
- New large text must ask for `--display-color`; the inherited colour is white.
- Existing gold-bordered controls (about a dozen declarations, mostly Settings
  and the boards) move to this when they're next touched; no sweep.
- Until they do, a page can mix both looks; new UI uses this one.
- Focus stays visible through `--focus-ring`, which no longer has to compete
  with a gold resting border.
