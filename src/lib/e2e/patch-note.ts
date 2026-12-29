import type { PatchNote } from "#lib/patch-notes/patch-notes.js";

/** A note with clips for Playwright, which answers for the clips' files. */
export const E2E_CLIP_NOTE: PatchNote = {
  slug: "2026-01-01-e2e-clips",
  title: "Test clips",
  date: "2026-01-01",
  summary: "A note with clips.",
  body: `## First

Before the clip.

![First clip](e2e-one.mp4 "Look at the top. | Look in the menu.")

After the clip.

![Second clip](e2e-two.mp4 "Second sentence.")

![Third clip](e2e-three.mp4 "Third sentence.")`,
};
