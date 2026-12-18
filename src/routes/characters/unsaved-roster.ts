import { beforeNavigate } from "$app/navigation";
import { page } from "$app/state";
import type { RosterDraft } from "#lib/app/roster-draft.svelte.js";

/**
 * Ask before leaving with unsaved roster edits: the draft lives only on the
 * page that made it. The browser's own dialog, because it answers before a
 * Back press goes through. Call during component init.
 */
export function confirmLeavingUnsaved(roster: RosterDraft): void {
  beforeNavigate((nav) => {
    if (!roster.hasUnsavedChanges || roster.saving) return;
    if (nav.shallow || nav.to?.route.id === page.route.id) return;
    if (nav.type === "leave") nav.cancel();
    else if (!confirm("Leave without saving your roster changes?")) {
      nav.cancel();
    }
  });
}
