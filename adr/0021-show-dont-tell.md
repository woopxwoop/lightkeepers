# ADR-0021: Show, don't tell

- **Status:** Accepted (2026-12-15)
- **Decider:** repo owner
- **Enforced by:** architecture test rule 11 (length); review (the rest)

## Context

Agents overexplain. Text under headings, settings hints and tooltips kept
gaining sentences that repeated the heading, described the control beside them
or explained how a number was made. Players had to read to find what mattered.

## Decision

The interface explains itself. Before writing text, try an icon, number,
colour, bar, example or clearer label.

- **Default to no text.** Add a line only if a player would get something wrong
  without it.
- **One short sentence, 20 words at most**, in paragraphs, tooltips, popovers
  and `lede` / `hint` props. Aim for under 10.
- **Cut** anything that repeats the title or label, describes what is on screen,
  says how to use an ordinary control, or explains our method.
- **Tooltips add one fact the screen can't show:** a name, an exact value or a
  short definition. Nothing essential goes only in a tooltip.
- **Exceptions:** warnings about lost data, and text a player opens on purpose.
  They are listed with a reason in `LONG_UI_TEXT_ALLOWED`.

## Consequences

- Some context is gone from the page, such as how ranks are worked out.
- The test reads static text in components. Text built in scripts, and short
  text that adds nothing, still need review.
- Dev-only pages and the research UI are exempt.
