<script lang="ts">
  /** "Furina teams" or "Dendro teams": the teammate an artifact set needs. */
  import { elementColor } from "#lib/characters/element-colors.js";
  import type { Teammate } from "#lib/roster/artifact-guides.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import {
    buildGoodKeyMap,
    getCharacterPortrait,
    getElementIcon,
  } from "#lib/utils.js";

  let { needs, icon = true }: { needs: Teammate; icon?: boolean } = $props();

  let character = $derived(
    "character" in needs
      ? buildGoodKeyMap($charactersOwned).get(needs.character)
      : undefined,
  );
  let name = $derived(
    "character" in needs ? (character?.name ?? needs.character) : needs.element,
  );
</script>

<span class="teammate">
  {#if icon && "element" in needs}
    <span
      class="element"
      aria-hidden="true"
      style="--element-icon: url('{getElementIcon(
        needs.element,
      )}'); --element-color: {elementColor(needs.element)};"
    ></span>
  {:else if icon && character}
    <img
      class="portrait"
      src={getCharacterPortrait(character.name_id)}
      alt=""
      loading="lazy"
    />
  {/if}
  {name} teams
</span>

<style>
  .teammate {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .element {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
    background: var(--element-color);
    mask: var(--element-icon) center / contain no-repeat;
  }

  .portrait {
    width: 1.15rem;
    height: 1.15rem;
    flex-shrink: 0;
    object-fit: contain;
  }
</style>
