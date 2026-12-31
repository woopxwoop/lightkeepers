<script lang="ts">
  /** One character of the cast; with a `nameId` link, opens their drawer. */
  import { characterHref } from "#lib/characters/character-href.js";
  import { elementColor } from "#lib/characters/element-colors.js";
  import type { CharacterPortraitRef } from "#lib/definitions.js";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import ElementEmblem from "#lib/ui/components/ElementEmblem.svelte";

  let {
    character,
    tag,
    note,
    muted = false,
  }: {
    character: CharacterPortraitRef;
    /** Why they can join, when it isn't just that you own them. */
    tag?: string;
    note?: string;
    /** Can't join yet. */
    muted?: boolean;
  } = $props();
</script>

<li>
  <a
    class="tile"
    class:muted
    href={characterHref(character.name_id)}
    style:--tile-accent={elementColor(
      character.element,
      "var(--foreground-mid)",
    )}
  >
    <span class="art">
      <CharacterIcon {character} iconStyle="enka" loading="lazy" />
      {#if character.element}
        <span class="element"
          ><ElementEmblem element={character.element} /></span
        >
      {/if}
      {#if tag}<span class="tag">{tag}</span>{/if}
    </span>
    <span class="meta-name">{character.name ?? character.name_id}</span>
    {#if note}<span class="meta-sub">{note}</span>{/if}
  </a>
</li>

<style>
  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    min-width: 0;
    border-radius: var(--radius-md);
    text-align: center;
    text-decoration: none;
  }

  .tile > :global(.meta-name),
  .tile > :global(.meta-sub) {
    max-width: 100%;
  }

  .art {
    position: relative;
    width: 100%;
    margin-bottom: 0.15rem;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: color-mix(
      in srgb,
      var(--tile-accent) 24%,
      var(--background-mid)
    );
    transition: var(--control-transition);
  }

  .tile:hover .art {
    background: color-mix(
      in srgb,
      var(--tile-accent) 38%,
      var(--background-mid)
    );
  }

  .muted .art :global(img) {
    filter: saturate(0.5) brightness(0.65);
  }

  /* Full names: a second line beats a cut-off one. */
  .tile > :global(.meta-name) {
    overflow: visible;
    line-height: 1.2;
    white-space: normal;
    text-wrap: balance;
  }

  .element {
    position: absolute;
    top: 0.25rem;
    left: 0.25rem;
    display: flex;
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.7));
  }

  .element > :global(.emblem) {
    width: 1rem;
    height: 1rem;
  }

  .tag {
    position: absolute;
    right: 0;
    bottom: 0;
    padding: 0.1rem 0.4rem;
    border-top-left-radius: var(--radius-md);
    background: color-mix(in srgb, var(--background-color) 88%, transparent);
    font-size: 0.6875rem;
    font-weight: 600;
  }

  @media (max-width: 640px) {
    .tile > :global(.meta-name) {
      font-size: var(--text-xs);
    }
  }
</style>
