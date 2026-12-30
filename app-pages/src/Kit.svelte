<script lang="ts">
  import { buildKitIndex, groupKitIndex } from "#lib/characters/kit-index.js";
  import { enhanceExtra } from "#lib/characters/character-kit-text.js";
  import type { CharacterKit } from "#lib/types/character-kit.js";
  import GameText from "#lib/ui/components/GameText.svelte";
  import { getUiAssetUrl } from "#lib/utils.js";
  import type { Character } from "./characters.ts";
  import { fallback } from "./image.ts";
  import Hint from "./Hint.svelte";

  let { character, kit }: { character: Character; kit: CharacterKit | null } = $props();
  let entries = $derived(kit ? buildKitIndex(kit) : []);
  let selected = $state<string>();
  let active = $derived(entries.find((entry) => entry.id === selected) ?? entries[0]);
  let art = $derived([character.splash, character.art].filter(Boolean));
  let artFailed = $state(0);

  function resolveLink(ref: string) {
    return entries.some((entry) => entry.id === `kit-${ref}`) ? `#kit-${ref}` : null;
  }

  // Follow links within the kit without navigating the app window.
  function follow(node: HTMLElement) {
    function choose(event: MouseEvent) {
      const link = (event.target as Element).closest("a.game-link");
      if (!link) return;
      event.preventDefault();
      selected = link.getAttribute("href")?.slice(1);
    }
    node.addEventListener("click", choose);
    return () => node.removeEventListener("click", choose);
  }
</script>

{#if active}
  <div class="kit">
    {#if art[artFailed]}
      <img class="art" src={art[artFailed]} alt="" draggable="false" onerror={() => artFailed++} />
    {/if}
    <nav aria-label="Kit">
      <h2>{character.name}</h2>
      {#each groupKitIndex(entries) as { group, entries: choices } (group)}
        <div class="group" role="group" aria-label={group}>
          <h3>{group}</h3>
          {#each choices as { id, title, label, detail } (id)}
            <Hint {title} lines={[detail.name]}>
              <button
                aria-pressed={active.id === id}
                aria-label="{title}, {detail.name}"
                onclick={() => (selected = id)}
              >
                {#if detail.icon}
                  <img src={getUiAssetUrl(detail.icon)} alt="" draggable="false" onerror={fallback} />
                {:else}
                  {label}
                {/if}
              </button>
            </Hint>
          {/each}
        </div>
      {/each}
    </nav>
    {#key active.id}
      {@const { name, description, enhanceDescription } = active.detail}
      {@const enhanced = enhanceExtra(description, enhanceDescription)}
      <article {@attach follow} aria-live="polite">
        <h3>{name}</h3>
        {#if enhanced?.mode !== "replace"}
          <GameText text={description} {resolveLink} colorClasses />
        {/if}
        {#if enhanced}
          <GameText text={enhanced.text} {resolveLink} colorClasses />
        {/if}
      </article>
    {/key}
  </div>
{:else}
  <p>No kit for {character.name} yet.</p>
{/if}

<style>
  p {
    text-align: center;
    margin-top: 1.7rem;
    color: var(--foreground-quiet);
  }
  .kit {
    position: relative;
    min-height: 0;
    flex: 1;
    display: grid;
    grid-template-columns: 13.25rem minmax(0, 39rem);
    gap: 1rem;
    overflow: hidden;
  }
  .art {
    position: absolute;
    right: 0;
    top: -12.5%;
    height: 125%;
    width: min(23.5rem, calc(100% - 52.5rem));
    object-fit: cover;
    object-position: 55% center;
    mask-image: linear-gradient(90deg, transparent, black 100%);
    opacity: 0.65;
  }
  nav,
  article {
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar-thumb) transparent;
    padding: 1.15rem 0.65rem 1.15rem 1.15rem;
  }
  article {
    padding-left: 0;
    user-select: text;
    overflow-wrap: anywhere;
  }
  h2,
  h3 {
    margin: 0;
    font:
      600 1.14rem/1.35 Plex,
      sans-serif;
  }
  h2 {
    color: var(--display-color);
    font-size: 1.86rem;
  }
  article h3 {
    margin-bottom: 0.45rem;
  }
  .group {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.286rem;
    margin-top: 1rem;
  }
  .group h3 {
    font-size: 1rem;
    grid-column: 1 / -1;
    margin-bottom: 0.1rem;
  }
  button {
    height: 3.43rem;
    background: var(--control-fill);
    border-radius: 0.714rem;
    padding: 0;
    display: grid;
    place-items: center;
  }
  button:hover {
    background: var(--control-fill-hover);
  }
  button[aria-pressed="true"] {
    background: rgb(var(--tint, 255 255 255) / 0.4);
  }
  button img {
    width: 2.43rem;
    opacity: 0.9;
  }
  button[aria-pressed="true"] img,
  button:hover img {
    opacity: 1;
  }
  article :global(.game-text + .game-text) {
    margin-top: 0.75rem;
  }
  article :global(.game-color-ffd780) {
    color: var(--foreground-color);
    font-weight: 700;
  }
  @media (max-width: 940px) {
    .art {
      display: none;
    }
  }
  @media (max-height: 540px) {
    h2 {
      font-size: 1.43rem;
    }
    nav {
      padding-block: 0.3rem;
    }
    .group {
      margin-top: 0.3rem;
    }
    .group h3 {
      display: none;
    }
    button {
      height: 2.28rem;
    }
    button img {
      width: 2rem;
    }
  }
  @media (max-width: 620px) {
    .kit {
      grid-template-columns: 8rem minmax(0, 1fr);
      gap: 0.4rem;
    }
    nav {
      padding-inline: 0.3rem;
    }
    h2 {
      font-size: 1.2rem;
      overflow-wrap: anywhere;
    }
    .group h3 {
      font-size: 0.85rem;
    }
    button {
      height: 2.25rem;
    }
    button img {
      width: 1.8rem;
    }
  }
</style>
