<script lang="ts">
  /** The floating save bar for a page's roster draft, shown when it has news. */
  import type { RosterDraft } from "#lib/app/roster-draft.svelte.js";
  import RosterSaveBar from "#lib/ui/components/RosterSaveBar.svelte";

  let {
    roster,
    errorsOnly = false,
  }: {
    roster: RosterDraft;
    /** Another bar on screen already has Save and Cancel. */
    errorsOnly?: boolean;
  } = $props();

  let shown = $derived(
    !!roster.shownError ||
      (!errorsOnly && (roster.canSave || roster.saving || roster.savedVisible)),
  );
</script>

{#if shown}
  <!-- Own stacking layer: the bar's z-index alone sits under the drawer. -->
  <div class="save-layer">
    <RosterSaveBar
      saving={roster.saving}
      unsent={roster.unsent}
      canSave={roster.canSave}
      hasUnsavedChanges={roster.hasUnsavedChanges}
      savedVisible={roster.savedVisible}
      shownError={roster.shownError}
      changedCount={roster.changedCount}
      onCancel={roster.cancel}
      onSave={roster.save}
    />
  </div>
{/if}

<style>
  .save-layer {
    position: relative;
    z-index: 45;
  }
</style>
