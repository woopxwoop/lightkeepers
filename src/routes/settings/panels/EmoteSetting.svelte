<script lang="ts">
  /** Display settings row that opens the emote picker. */
  import { displayPreferences } from "#lib/stores/preferences.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmotePickerModal from "#lib/ui/components/EmotePickerModal.svelte";

  let open = $state(false);
  let count = $derived(Object.keys($displayPreferences.characterEmotes).length);
</script>

<div class="emote-setting">
  <div>
    <span class="label">Character Emotes</span>
    <p class="desc">
      Pick an in-game emote to represent a character instead of the icon above.
      {#if count > 0}{count} picked.{/if}
    </p>
  </div>
  <Button onclick={() => (open = true)}>Choose emotes</Button>
</div>

<EmotePickerModal {open} onClose={() => (open = false)} />

<style>
  .emote-setting {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 0;
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .emote-setting :global(.btn) {
    flex-shrink: 0;
  }

  .label {
    color: var(--foreground-color);
    font-size: var(--text-sm);
  }

  .desc {
    margin: 0.25rem 0 0;
    max-width: 42rem;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }
</style>
