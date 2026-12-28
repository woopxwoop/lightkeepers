<script lang="ts">
  /** Saved material amounts: how old they are, Remove and Undo (ADR-0044). */
  import { amountsFrom } from "#lib/app/owned-materials.js";
  import { useOwnedMaterials } from "#lib/app/owned-materials.svelte.js";
  import Button from "#lib/ui/components/Button.svelte";
  import SettingsRow from "./SettingsRow.svelte";

  const owned = useOwnedMaterials();

  const hint = $derived(
    owned.error ||
      (owned.saved
        ? amountsFrom(owned.saved.updatedAt)
        : "Removed until your next import or sync"),
  );
</script>

{#if owned.saved || owned.removed}
  <SettingsRow label="Owned materials" {hint}>
    <!-- One button, so keyboard focus stays on it. -->
    <Button
      aria-disabled={owned.busy}
      onclick={owned.saved ? owned.remove : owned.undo}
      >{owned.saved ? "Remove" : "Undo"}</Button
    >
  </SettingsRow>
{/if}
