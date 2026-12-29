<script lang="ts">
  /**
   * Head of the Build Audit panel: portrait, where the character stands, and
   * what the player can do with them. All there is for an ignored character.
   */
  import type { Snippet } from "svelte";
  import type { CharacterOwned } from "#lib/definitions.js";
  import { elementBg } from "#lib/characters/element-colors.js";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";

  let {
    character,
    href,
    kicker,
    why = null,
    titled = true,
    ignored = false,
    onignore,
    action,
  }: {
    character: CharacterOwned;
    href: string;
    kicker: string;
    why?: string | null;
    /** False in the phone sheet, whose head already shows the name. */
    titled?: boolean;
    ignored?: boolean;
    /** Shows the Ignore link. */
    onignore?: () => void;
    action?: Snippet;
  } = $props();

  let name = $derived(character.name ?? character.name_id);
</script>

<header class="hero">
  <a
    class="hero-portrait"
    class:ignored
    {href}
    tabindex="-1"
    aria-hidden="true"
    style="background: {elementBg(character.element)};"
  >
    <CharacterIcon {character} iconStyle="enka" loading="lazy" />
  </a>
  <div class="hero-text">
    <span class="hero-kicker">{kicker}</span>
    {#if titled}
      <h2 class="hero-name">{name}</h2>
    {/if}
    {#if why}
      <p class="hero-why">{why}</p>
    {/if}
  </div>
  <div class="hero-actions">
    <span class="hero-links">
      <a class="text-link" {href}>Open Builds</a>
      {#if onignore}
        <button
          type="button"
          class="text-link hero-ignore"
          aria-label="Ignore {name}"
          data-ignore-toggle
          onclick={onignore}>Ignore</button
        >
      {/if}
    </span>
    {@render action?.()}
  </div>
</header>

<style>
  .hero {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-4);
  }

  .hero-portrait {
    flex-shrink: 0;
    display: block;
    width: 72px;
    height: 72px;
    overflow: hidden;
    border-radius: var(--radius-lg);
  }

  .hero-portrait.ignored {
    filter: grayscale(1);
  }

  .hero-text {
    flex: 1 1 14rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .hero-kicker {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .hero-name {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 600;
    line-height: 1.15;
    color: var(--display-color);
  }

  .hero-why {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .hero-actions,
  .hero-links {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--text-sm);
  }

  .hero-ignore {
    cursor: pointer;
  }

  @media (max-width: 640px) {
    .hero-portrait {
      width: 56px;
      height: 56px;
    }

    .hero-actions {
      flex: 1 1 100%;
      justify-content: space-between;
    }
  }
</style>
