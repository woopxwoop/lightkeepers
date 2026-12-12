<script lang="ts">
  /**
   * Headshot → emote, for the visitor's latest picks. Each opens the picker on that character.
   */
  import { emoteImageUrl, HEADSHOT } from "#lib/characters/emotes.js";
  import { displayPreferences } from "#lib/stores/preferences.js";
  import { charactersOwned } from "#lib/stores/roster.js";
  import { getCharacterPortrait, uiAssetNameId } from "#lib/utils.js";

  let { onpick }: { onpick: (nameId: string) => void } = $props();

  const SHOWN = 3;

  const examples = $derived.by(() => {
    // Choices are keyed by art name, newest pick last.
    return Object.entries($displayPreferences.characterEmotes)
      .filter(([, emote]) => emote !== HEADSHOT)
      .reverse()
      .flatMap(([art, emote]) => {
        const owner = $charactersOwned.find(
          (c) => uiAssetNameId(c.name_id) === art,
        );
        return owner
          ? [{ nameId: owner.name_id, name: owner.name ?? art, emote }]
          : [];
      })
      .slice(0, SHOWN);
  });
</script>

{#if examples.length > 0}
  <div class="examples">
    {#each examples as { nameId, name, emote } (nameId)}
      <button
        type="button"
        aria-label="Choose an emote for {name}"
        onclick={() => onpick(nameId)}
      >
        <span class="swap">
          <img
            src={getCharacterPortrait(nameId)}
            alt=""
            loading="lazy"
            decoding="async"
          />
          <span class="arrow" aria-hidden="true">→</span>
          <img
            src={emoteImageUrl(emote, 128)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </span>
        <span class="name">{name}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .examples {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.75rem;
    width: 100%;
    max-width: 32rem;
  }

  button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    padding: 0.6rem 0.35rem 0.5rem;
    border: none;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-mid);
    cursor: pointer;
    transition: var(--control-transition);
  }

  button:hover {
    background: var(--control-fill-hover);
    color: var(--foreground-color);
  }

  .swap {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    width: 100%;
  }

  img {
    flex: 0 1 3.5rem;
    min-width: 0;
    aspect-ratio: 1;
    object-fit: contain;
  }

  .arrow {
    font-size: var(--text-sm);
  }

  .name {
    overflow: hidden;
    max-width: 100%;
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
