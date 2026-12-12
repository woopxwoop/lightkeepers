# ADR-0018: Small character labels use the headshot or emote; teams use cards

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

Character art follows the Display setting (portrait, headshot or TCG card).
In small slots (20–80px) a card is mostly costume and background, so the
character is hard to recognise. Users can also pick an in-game emote for a
character, which reads well at those sizes but looks out of place among cards.

## Decision

1. **A label beside a name or a row uses the headshot:** search lists, timeline
   lanes, audit rows, planner goals, sync diffs. Pass `iconStyle="enka"` to
   `CharacterIcon`, or use `characterHeadshotUrl()` for a plain `<img>`.
2. **The character or team itself follows the Display setting:** boards, team
   lists, character grids and page heroes.
3. **A picked emote replaces the headshot only**, never a card or portrait.
4. **An action that moves a picture within a page keeps its art.** "Other teams"
   rows move onto the board, so they stay cards however small they are. The
   Build Audit row and its detail header are both headshots.

## Consequences

Small lists are readable whatever the Display setting. "Other teams" on mobile
and the summary supports stay cramped; crop the card closer rather than
changing the art. Opening a character's own page still goes from an emote to
large art, which is fine because it is a new page.
