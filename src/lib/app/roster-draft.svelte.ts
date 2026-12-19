/**
 * A page's editable copy of the roster (owned flags + per-character progress).
 *
 * The Characters page's edit mode and its drawer's You tab share one, so there
 * is one roster save flow. The synced document (`roster-sync.ts`) owns
 * storage, accounts and the server; the shared draft (`draft.svelte.ts`) owns
 * following it. This adds the editor surface: per-character edits, the
 * changed count, and turning a save result into status text.
 *
 * Call during component initialization.
 */

import { rosterSync } from "#lib/app/roster-sync.js";
import { cloneRosterProgress } from "#lib/roster/roster-progress.js";
import { useSyncedDraft } from "#lib/sync/draft.svelte.js";
import { isSaved } from "#lib/sync/synced-doc.js";
import {
  rosterDocOf,
  rosterDocSpec,
  rosterOwnedFrom,
} from "#lib/sync/roster-doc.js";
import type {
  Character,
  CharacterOwned,
  RosterProgress,
} from "#lib/definitions.js";
import { get } from "svelte/store";

export type RosterDraft = {
  /** The editor's roster, joined onto the catalog. Assign to edit. */
  draft: CharacterOwned[];
  /** The stored roster has been shown at least once. */
  readonly hydrated: boolean;
  readonly saving: boolean;
  /** The editor differs from what is stored. */
  readonly hasUnsavedChanges: boolean;
  /** There are edits that neither storage nor a running save has. */
  readonly leavingLosesEdits: boolean;
  /** The same for closing the tab, which also ends a running save. */
  readonly closingLosesEdits: boolean;
  /** Stored edits the server has not accepted (a failed upload): Save retries. */
  readonly unsent: boolean;
  readonly canSave: boolean;
  /** "Saved" flash after a successful save, hidden once anything changes. */
  readonly savedVisible: boolean;
  /** Save or sync error to show, if any. */
  readonly shownError: string;
  /** Characters whose owned flag or progress differs from the stored copy. */
  readonly changedCount: number;
  setOwned(nameId: string, owned: boolean): void;
  /** Bulk version (e.g. "add all shown"): one draft update. */
  setOwnedMany(nameIds: Iterable<string>, owned: boolean): void;
  /** Ignored for characters the draft doesn't own. */
  setProgress(nameId: string, progress: RosterProgress): void;
  save(): Promise<void>;
  cancel(): void;
};

export function useRosterDraft(characters: () => Character[]): RosterDraft {
  const doc = rosterSync();
  const roster = useSyncedDraft(doc, {
    toDraft: (stored) => rosterOwnedFrom(characters(), stored),
    fromDraft: (owned, baseline) => rosterDocOf(owned, baseline),
    sameContent: (a, b) => rosterDocSpec.equal(rosterDocOf(a), rosterDocOf(b)),
  });

  let showSaved = $state(false);
  let savedGeneration = 0;
  /** The draft revision the running save took. */
  let submitted = -1;
  let rosterError = $state("");

  const shownError = $derived(rosterError || (roster.error ?? ""));
  const hasUnsavedChanges = $derived(roster.unsaved);
  const unsent = $derived(
    roster.unsent && roster.status !== "saving" && !hasUnsavedChanges,
  );

  /**
   * Counted against the draft's own baseline (what `unsaved` uses), not
   * `$charactersOwned`, which a Save updates before the request returns.
   */
  const savedById = $derived(
    new Map(
      rosterOwnedFrom(characters(), roster.baseline).map((c) => [c.name_id, c]),
    ),
  );
  const changedCount = $derived(
    roster.draft.reduce((count, c) => {
      const prev = savedById.get(c.name_id);
      if (!prev) return count + 1;
      if (c.isOwned !== prev.isOwned) return count + 1;
      // Same progress clone the snapshot uses for equality.
      if (
        JSON.stringify(cloneRosterProgress(c.progress) ?? null) !==
        JSON.stringify(cloneRosterProgress(prev.progress) ?? null)
      ) {
        return count + 1;
      }
      return count;
    }, 0),
  );

  function flashSaved() {
    const generation = ++savedGeneration;
    showSaved = true;
    setTimeout(() => {
      if (generation === savedGeneration) showSaved = false;
    }, 2000);
  }

  /**
   * Save through the roster document. A draft started from an older roster
   * is compared with the newer one (`basedOn`); a difference opens the
   * "Use cloud / Upload this device" popup instead of overwriting.
   */
  async function save() {
    if (roster.saving) return;
    rosterError = "";
    // A previous save's "Saved" must not cover this one's result.
    savedGeneration += 1;
    showSaved = false;

    try {
      submitted = roster.revision;
      const result = await roster.save();
      if (result.account !== get(doc.view).account) return;
      switch (result.status) {
        case "sent":
        case "local":
          // A guest save storage refused is not saved; the view says why.
          if (isSaved(result)) flashSaved();
          break;
        case "unsent":
          rosterError = !result.stored
            ? "Couldn't save — keep this tab open and try again"
            : result.error
              ? `Saved on this device — not synced: ${result.error}`
              : "Saved on this device — not synced";
          break;
      }
    } catch (e) {
      console.error("Roster save error:", e);
      rosterError = `Something went wrong — your changes may not be saved (${(e as Error)?.name ?? typeof e})`;
    }
  }

  // Undoing the edit a running save took looks unchanged until it lands,
  // so during a save any edit since it started counts.
  const leavingLosesEdits = () =>
    roster.saving ? roster.revision !== submitted : hasUnsavedChanges;

  return {
    get draft() {
      return roster.draft;
    },
    set draft(next) {
      roster.draft = next;
    },
    get hydrated() {
      return roster.hydrated;
    },
    get saving() {
      return roster.saving;
    },
    get hasUnsavedChanges() {
      return hasUnsavedChanges;
    },
    get leavingLosesEdits() {
      return leavingLosesEdits();
    },
    get closingLosesEdits() {
      return leavingLosesEdits() || (roster.saving && roster.unstored);
    },
    get unsent() {
      return unsent;
    },
    get canSave() {
      return hasUnsavedChanges || unsent;
    },
    get savedVisible() {
      return showSaved && !hasUnsavedChanges;
    },
    get shownError() {
      return shownError;
    },
    get changedCount() {
      return changedCount;
    },
    setOwned(nameId, owned) {
      roster.draft = roster.draft.map((c) =>
        c.name_id === nameId ? { ...c, isOwned: owned } : c,
      );
    },
    setOwnedMany(nameIds, owned) {
      const ids = new Set(nameIds);
      roster.draft = roster.draft.map((c) =>
        ids.has(c.name_id) && c.isOwned !== owned
          ? { ...c, isOwned: owned }
          : c,
      );
    },
    setProgress(nameId, progress) {
      roster.draft = roster.draft.map((c) =>
        c.name_id === nameId && c.isOwned
          ? { ...c, progress: cloneRosterProgress(progress) ?? progress }
          : c,
      );
    },
    save,
    cancel() {
      roster.cancel();
      rosterError = "";
    },
  };
}
