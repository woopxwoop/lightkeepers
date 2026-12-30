<script lang="ts">
  /**
   * A nav section's pages as tabs. Real links, so each page keeps
   * its own URL and SSR; client navigation makes the switch instant.
   * Every section page renders them; from 1280px they hide there and the nav
   * bar shows its own copy, so only one is ever visible.
   */
  import { page } from "$app/state";
  import {
    isPathActive,
    navSections,
    type NavSection,
  } from "#lib/ui/nav-links.js";

  let {
    section: id,
    inBar = false,
  }: { section: NavSection["id"]; inBar?: boolean } = $props();

  const section = $derived(navSections.find((entry) => entry.id === id));
</script>

{#if section}
  <nav
    class="section-tabs"
    class:in-bar={inBar}
    aria-label="{section.label} pages"
  >
    {#each section.links as link (link.path)}
      <a
        class="section-tab"
        href={link.path}
        data-sveltekit-preload-data={link.preload}
        aria-current={isPathActive(page.url.pathname, link.path)
          ? "page"
          : undefined}>{link.label}</a
      >
    {/each}
  </nav>
{/if}

<style>
  .section-tabs {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.2rem;
    margin-bottom: var(--space-2);
    border-radius: calc(var(--radius-md) + 0.2rem);
    background: var(--control-fill);
    align-self: flex-start;
  }

  .section-tabs.in-bar {
    display: none;
    margin-bottom: 0;
    align-self: center;
    white-space: nowrap;
  }

  /* The bar has room for the widest section from here (ADR-0017). */
  @media (min-width: 1280px) {
    .section-tabs {
      display: none;
    }

    .section-tabs.in-bar {
      display: inline-flex;
    }
  }

  .section-tab {
    display: grid;
    place-items: center;
    min-height: calc(var(--control-height) - 0.4rem);
    padding: 0 0.9rem;
    border-radius: var(--radius-md);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-mid);
    text-decoration: none;
    transition: var(--control-transition);
  }

  .section-tab:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .section-tab[aria-current="page"] {
    background: var(--display-color);
    color: var(--display-ink);
  }

  /* Four tabs share a phone's width, whatever their padding would be. */
  @media (max-width: 30rem) {
    .section-tabs:has(:nth-child(4)) {
      align-self: stretch;
      gap: 0;
    }

    .section-tabs:has(:nth-child(4)) .section-tab {
      flex: 1 1 auto;
      padding-inline: 0;
      text-align: center;
    }
  }

  /* Long tabs still fit the narrowest phones. */
  @media (max-width: 24rem) {
    .section-tab {
      padding-inline: 0.5rem;
      font-size: var(--text-xs);
    }
  }
</style>
