# ADR-0047: Patch notes can show clips

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** `patch-notes.test.ts` (files exist, words unchanged), `tests/patch-notes.spec.ts`, `publish-patch-notes.test.mjs`

## Context

The popup announced a release with one line of text. A short recording shows a new feature faster. Notes are also posted to GitHub and Discord, which must never post twice.

## Decision

- A clip is one line in a note: `![Title](name.mp4 "Sentence")`. Its files sit in `patch-notes/clips/`, in a wide and a phone cut, each with a first frame and a result frame.
- A note with clips opens the popup in ModalSheet's `media` size: the clip fills the top and the close button floats over it. This is the one size without the shared head row and padding from ADR-0005. Notes without clips keep the plain popup.
- A video loads only when its clip is shown, in the cut for that screen. With reduced motion, the result frame shows with a Play button. If a video fails, its still stays.
- The Discord message carries the desktop cuts as attachments when it is first posted. Edits keep those files: changing a clip later only changes the site. GitHub releases get the words only.

## Consequences

- Each clip adds about 1.2 MB to the repo for good, so clips are for main features only.
- A wrong clip on Discord has to be replaced by hand.
- `patch-notes/recorder/` films clips, so later notes look the same. It isn't part of the site.
