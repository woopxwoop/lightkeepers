import { beforeNavigate } from "$app/navigation";
import type { RosterDraft } from "#lib/app/roster-draft.svelte.js";

/**
 * Ask before leaving with unsaved roster edits: the draft lives only on the
 * page that made it. The browser's own dialog, because it answers before a
 * Back press goes through. Call during component init.
 */
export function confirmLeavingUnsaved(roster: RosterDraft): void {
  beforeNavigate((nav) => {
    if (nav.type === "leave") {
      if (roster.closingLosesEdits) nav.cancel();
      return;
    }
    if (!roster.leavingLosesEdits) return;
    if (nav.shallow || nav.to?.url.pathname === nav.from?.url.pathname) return;
    if (!confirm("Leave without saving your roster changes?")) {
      nav.cancel();
    }
  });
}
