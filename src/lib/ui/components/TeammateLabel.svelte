<script lang="ts">
  /** "Furina teams", "Dendro teams" or "Lunar teams": what an artifact set needs. */
  import { elementColor } from "#lib/characters/element-colors.js";
  import { reactionIcons, reactionName } from "#lib/characters/reactions.js";
  import type { Teammate } from "#lib/roster/artifact-guides.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import {
    buildGoodKeyMap,
    getCharacterPortrait,
    getElementIcon,
    getUiMaskIcon,
  } from "#lib/utils.js";

  let { needs, icon = true }: { needs: Teammate; icon?: boolean } = $props();

  let character = $derived(
    "character" in needs
      ? buildGoodKeyMap($charactersOwned).get(needs.character)
      : undefined,
  );
  let name = $derived.by(() => {
    if ("element" in needs) return needs.element;
    if ("reaction" in needs) return reactionName(needs.reaction);
    return character?.name ?? needs.character;
  });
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
  {:else if icon && "reaction" in needs}
    <span class="reactions" aria-hidden="true">
      {#each reactionIcons(needs.reaction) as { icon, colors } (icon)}
        <span
          class="reaction"
          style="--reaction-icon: url('{getUiMaskIcon(
            icon,
          )}'); --first: {colors[0]}; --second: {colors[1]};"
        ></span>
      {/each}
    </span>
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

  /* Taller than the line it sits in, so the negative margin keeps the row's
     height the same as for the other labels. */
  .reactions {
    display: flex;
    flex-shrink: 0;
    margin-block: -0.5rem;
  }

  /* The game's art is white symbols on a grey star or moon. Multiplying gives
     each symbol its element's colour and keeps the shading. */
  .reaction {
    width: 1.65rem;
    height: 1.65rem;
    background:
      var(--reaction-icon) center / contain no-repeat,
      linear-gradient(135deg, var(--first) 50%, var(--second) 50%);
    background-blend-mode: multiply;
    mask: var(--reaction-icon) center / contain no-repeat;
  }

  .reaction + .reaction {
    margin-left: -0.1rem;
  }

  .portrait {
    width: 1.15rem;
    height: 1.15rem;
    flex-shrink: 0;
    object-fit: contain;
  }
</style>
