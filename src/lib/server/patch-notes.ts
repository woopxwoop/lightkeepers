/** Patch notes with their clips' files, for the popup and the note page. */
import type { Cookies } from "@sveltejs/kit";
import { E2E_CLIP_NOTE } from "#lib/e2e/patch-note.js";
import {
  clipUrl,
  getPatchNote,
  listPatchNotes,
} from "#lib/patch-notes/patch-notes-catalog.js";
import {
  patchNoteParts,
  type ClipCut,
  type PatchNote,
  type PatchNoteClip,
  type PlayableClip,
  type PopupNote,
} from "#lib/patch-notes/patch-notes.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";

function playable(clip: PatchNoteClip): PlayableClip {
  const cut = (kind: "wide" | "phone"): ClipCut => ({
    video: clipUrl(`${clip.name}-${kind}.mp4`),
    still: clipUrl(`${clip.name}-${kind}.webp`),
    result: clipUrl(`${clip.name}-${kind}-result.webp`),
  });
  return { ...clip, wide: cut("wide"), phone: cut("phone") };
}

export function findPatchNote(slug: string): PatchNote | undefined {
  if (isPlaywrightE2e() && slug === E2E_CLIP_NOTE.slug) return E2E_CLIP_NOTE;
  return getPatchNote(slug);
}

/** The note's body in order: markdown, and clips ready to play. */
export function playableParts(note: PatchNote): (string | PlayableClip)[] {
  return patchNoteParts(note.body).map((part) =>
    typeof part === "string" ? part : playable(part),
  );
}

/**
 * The note to announce. Playwright gets none, so the popup never blocks other
 * tests, unless a test names one in the `e2e_patch_note` cookie.
 */
export function popupNote(cookies: Cookies): PopupNote | null {
  const note = isPlaywrightE2e()
    ? findPatchNote(cookies.get("e2e_patch_note") ?? "")
    : listPatchNotes()[0];
  if (!note) return null;
  const { slug, title, date, summary } = note;
  const clips = playableParts(note).filter((part) => typeof part !== "string");
  return { slug, title, date, summary, clips };
}
