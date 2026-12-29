import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { renderPatchNoteBody } from "#lib/patch-notes/patch-notes.js";
import { findPatchNote, playableParts } from "#lib/server/patch-notes.js";

export const load: PageServerLoad = async ({ params }) => {
  const note = findPatchNote(params.slug);
  if (!note) {
    error(404, "Patch note not found");
  }
  return {
    note: {
      slug: note.slug,
      title: note.title,
      date: note.date,
      summary: note.summary,
      parts: playableParts(note).map((part) =>
        typeof part === "string" ? renderPatchNoteBody(part) : part,
      ),
    },
    seo: {
      title: `${note.title} · Patch notes · Lightkeepers`,
      description: note.summary,
    },
  };
};
