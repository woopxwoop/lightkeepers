<script lang="ts">
  /**
   * One card in the characters grid: a link that opens the drawer or, while
   * the roster is being edited, a button that toggles ownership.
   */
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import { elementColor } from "#lib/characters/element-colors.js";
  import { getElementIcon } from "#lib/utils.js";
  import type { CharacterOwned } from "#lib/definitions.js";
  import { prefetchPaneData } from "./pane-data.js";

  let {
    character,
    editing,
    active,
    rosterKnown,
    changed,
    ontoggle,
    onpick,
  }: {
    character: CharacterOwned;
    editing: boolean;
    /** Its drawer is open. */
    active: boolean;
    /** The account's roster has loaded, so "not owned" means something. */
    rosterKnown: boolean;
    /** Ownership differs from the saved roster. */
    changed: boolean;
    ontoggle: () => void;
    onpick: () => void;
  } = $props();

  /** Card width per `.gallery` breakpoint in the page (page width ÷ columns). */
  const CARD_SIZES =
    "(min-width: 1280px) 12vw, (min-width: 1024px) 16vw, (min-width: 768px) 22vw, 30vw";

  let accent = $derived(elementColor(character.element, "var(--accent-1)"));
</script>

{#if editing}
  <button
    type="button"
    id="card-{character.name_id}"
    class="card"
    class:owned={character.isOwned}
    class:dimmed={!character.isOwned}
    aria-pressed={character.isOwned}
    aria-label="{character.name ?? character.name_id}: {character.isOwned
      ? 'owned'
      : 'not owned'}"
    style="--card-accent: {accent};"
    onclick={ontoggle}
  >
    <span class="card-art"
      ><CharacterIcon
        {character}
        zoom={0.68}
        loading="lazy"
        sizes={CARD_SIZES}
      /></span
    >
    <span class="card-shade" aria-hidden="true"></span>
    <span class="card-check" aria-hidden="true"
      >{character.isOwned ? "✓" : "+"}</span
    >
    {#if changed}
      <span class="card-badge card-change"
        >{character.isOwned ? "Added" : "Removed"}</span
      >
    {/if}
    <span class="card-copy">
      <span class="card-name">{character.name ?? character.name_id}</span>
    </span>
  </button>
{:else}
  <a
    id="card-{character.name_id}"
    class="card"
    class:active
    class:dimmed={rosterKnown && !character.isOwned}
    href="?c={character.name_id}"
    aria-current={active ? "true" : undefined}
    style="--card-accent: {accent};"
    onclick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      onpick();
    }}
    onpointerenter={() => prefetchPaneData(character.name_id)}
    onfocus={() => prefetchPaneData(character.name_id)}
  >
    <!-- zoom 0.68 ≈ 1.35× crop: more of the art than the 2× icon crop. -->
    <span class="card-art"
      ><CharacterIcon
        {character}
        zoom={0.68}
        loading="lazy"
        sizes={CARD_SIZES}
      /></span
    >
    <span class="card-shade" aria-hidden="true"></span>
    <!-- Your data: a corner badge, apart from the character facts below. -->
    {#if character.isOwned && character.progress}
      <span class="card-badge">C{character.progress.constellation}</span>
    {/if}
    <span class="card-copy">
      {#if character.element}
        <span
          class="card-element"
          role="img"
          aria-label={character.element}
          title={character.element}
          style="--element-icon: url('{getElementIcon(character.element)}');"
        ></span>
      {/if}
      <span class="card-name">{character.name ?? character.name_id}</span>
      {#if rosterKnown && !character.isOwned}
        <span class="sr-only">not owned</span>
      {/if}
    </span>
  </a>
{/if}

<style>
  .card {
    position: relative;
    display: block;
    overflow: hidden;
    border-radius: var(--radius-lg);
    background: color-mix(
      in srgb,
      var(--card-accent) 14%,
      var(--background-mid)
    );
    text-decoration: none;
    transition:
      transform 160ms var(--control-ease),
      box-shadow 160ms var(--control-ease),
      opacity 160ms var(--control-ease);
  }

  .card:hover {
    transform: translateY(-2px);
  }

  .card.active {
    box-shadow: 0 0 0 2px var(--card-accent);
  }

  /* Not owned: gray, faded art. The name stays readable. */
  a.card.dimmed .card-art {
    opacity: 0.4;
    filter: grayscale(0.85);
    transition: opacity 160ms var(--control-ease);
  }

  /* ── Edit roster mode ── */
  button.card {
    width: 100%;
    padding: 0;
    border: 0;
    cursor: pointer;
    text-align: left;
  }

  button.card:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  button.card.dimmed {
    opacity: 0.6;
    filter: grayscale(0.85);
  }

  button.card.dimmed :global(img) {
    filter: brightness(0.7);
  }

  .card.owned {
    box-shadow: 0 0 0 2px rgb(220 224 230 / 0.85);
  }

  .card-check {
    position: absolute;
    top: var(--space-2);
    left: var(--space-2);
    display: grid;
    place-items: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--background-color) 60%, transparent);
    color: var(--foreground-color);
    box-shadow: inset 0 0 0 1.5px rgb(220 224 230 / 0.6);
    font-size: var(--text-sm);
    font-weight: 800;
    backdrop-filter: blur(4px);
  }

  .card.owned .card-check {
    background: var(--display-color);
    color: var(--display-ink);
    box-shadow: none;
  }

  .card-change {
    background: var(--display-color);
    color: var(--display-ink);
  }

  a.card.dimmed:is(:hover, .active) .card-art {
    opacity: 0.85;
  }

  button.card.dimmed:hover {
    opacity: 0.85;
  }

  .card-art {
    display: block;
  }

  .card-shade {
    position: absolute;
    inset: auto 0 0;
    height: 64%;
    background: linear-gradient(
      180deg,
      transparent 0%,
      color-mix(in srgb, var(--background-color) 92%, transparent) 70%
    );
    pointer-events: none;
  }

  .card-copy {
    position: absolute;
    inset: auto var(--space-3) var(--space-3);
    display: flex;
    align-items: flex-end;
    gap: 0.4rem;
  }

  .card-name {
    overflow: hidden;
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
    line-height: 1.15;
    text-overflow: ellipsis;
  }

  /* Narrow cards: smaller names, so "Sangonomiya" fits on a line. */
  @media (min-width: 1024px) and (max-width: 1535px) {
    .card-copy {
      inset-inline: 0.6rem 0.5rem;
      gap: 0.3rem;
    }

    .card-name {
      font-size: 1rem;
    }
  }

  @media (max-width: 767px) {
    .card-copy {
      inset-inline: 0.5rem;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.15rem;
    }

    .card-name {
      font-size: 0.8125rem;
    }
  }

  /* The emblem is a black silhouette: mask it and fill with the element colour. */
  .card-element {
    width: 1.1rem;
    height: 1.1rem;
    flex-shrink: 0;
    background: var(--card-accent);
    mask: var(--element-icon) center / contain no-repeat;
    filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.6));
  }

  .card-badge {
    position: absolute;
    top: var(--space-2);
    right: var(--space-2);
    padding: 0.15rem 0.45rem;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--background-color) 72%, transparent);
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-weight: 700;
    backdrop-filter: blur(4px);
  }

  @media (prefers-reduced-motion: reduce) {
    .card {
      transition: none;
    }
  }
</style>
