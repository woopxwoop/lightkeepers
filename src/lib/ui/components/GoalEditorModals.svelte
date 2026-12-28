<script lang="ts">
  /** The goal editor's two dialogs: pick a character or weapon, and configure. */
  import type { GoalEditor } from "#lib/app/goal-editor.svelte.js";
  import GoalConfigureModal from "#lib/ui/components/GoalConfigureModal.svelte";
  import GoalPickModal from "#lib/ui/components/GoalPickModal.svelte";

  let {
    editor,
    switchKind = false,
    onShowMaterials,
  }: {
    editor: GoalEditor;
    /** The pick dialog also asks whether it's a character or a weapon. */
    switchKind?: boolean;
    /** Adds a button that shows only this goal's materials. */
    onShowMaterials?: (goalId: string) => void;
  } = $props();
</script>

<GoalConfigureModal
  open={!!editor.configuringGoal}
  goal={editor.configuringGoal}
  catalog={editor.catalog}
  characterOptions={editor.characterOptions}
  weaponOptions={editor.weaponOptions}
  getCharacter={editor.portraitFor}
  onClose={editor.closeConfigure}
  onChange={editor.change}
  {onShowMaterials}
  onAutofillCharacter={(nameId, goalId) => void editor.autofill(nameId, goalId)}
/>
<GoalPickModal
  open={editor.picking !== null}
  kind={editor.picking ?? "character"}
  catalog={editor.catalog}
  options={editor.picking === "weapon"
    ? editor.weaponOptions
    : editor.characterOptions}
  bind:query={editor.pickQuery}
  bind:sortOwnedFirst={editor.sortOwnedFirst}
  ownedIds={editor.ownedIds}
  roster={editor.roster}
  getCharacter={editor.portraitFor}
  onKind={switchKind ? editor.beginPick : undefined}
  onClose={editor.cancelPick}
  onChoose={editor.choosePick}
/>
