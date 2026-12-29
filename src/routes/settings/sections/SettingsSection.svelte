<script lang="ts">
  /** One titled card on the settings page; `id` is its link target. */
  import type { Snippet } from "svelte";

  let {
    id,
    title,
    lede,
    children,
  }: { id: string; title: string; lede?: string; children: Snippet } = $props();
</script>

<section {id} class="settings-section" aria-labelledby="{id}-title">
  <header class="settings-section-head">
    <h2 id="{id}-title" class="section-title">{title}</h2>
    {#if lede}
      <p class="section-lede">{lede}</p>
    {/if}
  </header>
  {@render children()}
</section>

<style>
  .settings-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-width: 0;
    padding: 1.35rem 1.5rem;
    /* Only seen while a jump lands on the section. */
    border: var(--border-width) solid transparent;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
    /* Jump links land below the fixed nav. */
    scroll-margin-top: calc(var(--nav-height) + 1rem);
  }

  /* Shows where a jump landed, after the scroll has had time to arrive. */
  .settings-section:target {
    animation: landed 1.1s ease-out 0.35s;
  }

  @keyframes landed {
    25% {
      border-color: var(--display-color);
    }
  }

  .settings-section-head {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  @media (max-width: 639px) {
    .settings-section {
      padding: 1rem;
    }
  }
</style>
